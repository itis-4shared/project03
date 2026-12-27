import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');

const REQUIRED_QUIZ_TYPES = [
  'kanji_reading',
  'kanji_writing',
  'context_usage',
  'synonym',
  'grammar_usage',
];

const PURE_HIRAGANA_RE = /^[\u3041-\u3096ー]+$/;
const HANGUL_ANY_RE = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const KANJI_CHAR_RE = /[\u4E00-\u9FFF\u3400-\u4DBF々ヶ]/g;
const RUBY_TOKEN_RE = /([\u4E00-\u9FFF\u3400-\u4DBF々ヶ〆〇]+)\[([^\[\]\n]+)\]/g;
const KOREAN_PRONUNCIATION_LABEL_RE = /(?:발음|읽기|소리)\s*[:：]\s*[가-힣]/;
const KOREAN_READ_AS_RE = /['"‘“][가-힣\s·-]+['"’”]\s*(?:로|으로)\s*읽/;
const STANDALONE_KANA_HANGUL_PAREN_RE =
  /(?:^|[\s,.;:!?'"“”‘’()（）\-—/])([\u3041-\u3096\u30A1-\u30FAー]{2,})\s*[（(]\s*([가-힣][가-힣\s·-]*)\s*[)）]/g;

export function getKstDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function stripRubyAndTags(text) {
  return String(text ?? '')
    .replace(/<\/?u>/g, '')
    .replace(RUBY_TOKEN_RE, '$1');
}

function findBareKanji(text) {
  const stripped = String(text ?? '').replace(RUBY_TOKEN_RE, '');
  return stripped.match(KANJI_CHAR_RE) ?? [];
}

/**
 * Checks for prohibited Hangul pronunciation transcriptions.
 * Returns an array of descriptive error strings (empty if clean).
 */
export function detectKoreanPronunciation(value, fieldPath = 'root') {
  const errors = [];
  if (typeof value !== 'string') return errors;

  // 1. Hangul inside any ruby reading bracket [...]
  RUBY_TOKEN_RE.lastIndex = 0;
  let rubyMatch = RUBY_TOKEN_RE.exec(value);
  while (rubyMatch !== null) {
    if (HANGUL_ANY_RE.test(rubyMatch[2])) {
      errors.push(
        `${fieldPath}: 후리가나 괄호 [${rubyMatch[2]}] 안에 한글이 포함되어 있습니다.`
      );
    }
    rubyMatch = RUBY_TOKEN_RE.exec(value);
  }

  // 2. Explicit Korean pronunciation labels (e.g., "발음: 카이삿츠")
  if (KOREAN_PRONUNCIATION_LABEL_RE.test(value)) {
    errors.push(
      `${fieldPath}: 한국어 발음 표기 패턴(발음:/읽기:/소리:)이 감지되었습니다.`
    );
  }

  // 3. Explicit "'카이삿츠'로 읽..." pattern
  if (KOREAN_READ_AS_RE.test(value)) {
    errors.push(
      `${fieldPath}: 한국어로 발음을 읽어 적은 표현이 감지되었습니다.`
    );
  }

  // 4. Standalone kana followed by parenthesized Hangul (e.g., "かいさつ(카이삿츠)")
  STANDALONE_KANA_HANGUL_PAREN_RE.lastIndex = 0;
  let kanaMatch = STANDALONE_KANA_HANGUL_PAREN_RE.exec(value);
  while (kanaMatch !== null) {
    errors.push(
      `${fieldPath}: 가나 뒤 괄호 한글 발음 표기 의심("${kanaMatch[1]}(${kanaMatch[2]})").`
    );
    kanaMatch = STANDALONE_KANA_HANGUL_PAREN_RE.exec(value);
  }

  return errors;
}

/**
 * Validates a daily JLPT N3 JSON payload against the project schema and rules.
 */
export function validateDayData(
  data,
  {
    expectedDay = null,
    expectedDate = null,
    studiedWords = [],
    allowSelfWords = new Set(),
  } = {}
) {
  const errors = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['최상위 JSON이 객체가 아닙니다.'];
  }

  if (typeof data.day !== 'number' || !Number.isInteger(data.day) || data.day < 1) {
    errors.push(`day는 양의 정수여야 합니다. (현재: ${String(data.day)})`);
  } else if (expectedDay !== null && data.day !== expectedDay) {
    errors.push(`day가 예상 값(${expectedDay})과 다릅니다. (현재: ${data.day})`);
  }

  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    errors.push(`date는 YYYY-MM-DD 형식이어야 합니다. (현재: ${String(data.date)})`);
  } else if (expectedDate !== null && data.date !== expectedDate) {
    errors.push(`date가 예상 값(${expectedDate})과 다릅니다. (현재: ${data.date})`);
  }

  if (typeof data.title !== 'string' || !data.title.trim()) {
    errors.push('title이 비어 있습니다.');
  }
  if (typeof data.theme !== 'string' || !data.theme.trim()) {
    errors.push('theme이 비어 있습니다.');
  }

  const forbiddenWords = new Set(
    studiedWords.filter((w) => !allowSelfWords.has(w))
  );

  // Validate words
  if (!Array.isArray(data.words) || data.words.length !== 10) {
    errors.push(
      `words는 정확히 10개여야 합니다. (현재: ${
        Array.isArray(data.words) ? data.words.length : 'not-array'
      })`
    );
  }

  const wordById = new Map();
  const seenKanji = new Set();

  if (Array.isArray(data.words)) {
    data.words.forEach((word, idx) => {
      const prefix = `words[${idx}]`;
      if (!word || typeof word !== 'object') {
        errors.push(`${prefix}: 객체가 아닙니다.`);
        return;
      }

      if (typeof word.id !== 'string' || !word.id.trim()) {
        errors.push(`${prefix}.id가 비어 있습니다.`);
      } else if (wordById.has(word.id)) {
        errors.push(`${prefix}.id 중복: ${word.id}`);
      } else {
        wordById.set(word.id, word);
      }

      if (typeof word.kanji !== 'string' || !word.kanji.trim()) {
        errors.push(`${prefix}.kanji가 비어 있습니다.`);
      } else {
        if (HANGUL_ANY_RE.test(word.kanji)) {
          errors.push(`${prefix}.kanji에 한글이 포함되었습니다.`);
        }
        if (seenKanji.has(word.kanji)) {
          errors.push(`${prefix}.kanji 중복: ${word.kanji}`);
        }
        seenKanji.add(word.kanji);
        if (forbiddenWords.has(word.kanji)) {
          errors.push(`${prefix}.kanji가 기존 학습 단어와 중복됩니다: ${word.kanji}`);
        }
      }

      if (typeof word.reading !== 'string' || !PURE_HIRAGANA_RE.test(word.reading)) {
        errors.push(
          `${prefix}.reading은 순수 히라가나여야 합니다. (현재: ${String(word.reading)})`
        );
      }

      if (typeof word.ruby !== 'string' || !word.ruby.trim()) {
        errors.push(`${prefix}.ruby가 비어 있습니다.`);
      } else {
        if (HANGUL_ANY_RE.test(word.ruby)) {
          errors.push(`${prefix}.ruby에 한글이 포함되었습니다.`);
        }
        const bare = findBareKanji(word.ruby);
        if (bare.length > 0) {
          errors.push(`${prefix}.ruby에 후리가나가 누락된 한자가 있습니다: ${bare.join('')}`);
        }
        const strippedRuby = stripRubyAndTags(word.ruby);
        if (typeof word.kanji === 'string' && strippedRuby !== word.kanji) {
          errors.push(
            `${prefix}.ruby(${strippedRuby})가 kanji(${word.kanji})와 일치하지 않습니다.`
          );
        }
        errors.push(...detectKoreanPronunciation(word.ruby, `${prefix}.ruby`));
      }

      if (typeof word.meaning_ko !== 'string' || !word.meaning_ko.trim()) {
        errors.push(`${prefix}.meaning_ko가 비어 있습니다.`);
      } else {
        errors.push(...detectKoreanPronunciation(word.meaning_ko, `${prefix}.meaning_ko`));
      }

      if (typeof word.shinjitai_note !== 'string' || !word.shinjitai_note.trim()) {
        errors.push(`${prefix}.shinjitai_note가 비어 있습니다.`);
      } else {
        errors.push(
          ...detectKoreanPronunciation(word.shinjitai_note, `${prefix}.shinjitai_note`)
        );
      }

      if (!word.example || typeof word.example !== 'object') {
        errors.push(`${prefix}.example이 객체가 아닙니다.`);
      } else {
        const { jp_ruby: jpRuby, ko } = word.example;
        if (typeof jpRuby !== 'string' || !jpRuby.trim()) {
          errors.push(`${prefix}.example.jp_ruby가 비어 있습니다.`);
        } else {
          if (HANGUL_ANY_RE.test(jpRuby)) {
            errors.push(`${prefix}.example.jp_ruby에 한글이 포함되었습니다.`);
          }
          const bare = findBareKanji(jpRuby);
          if (bare.length > 0) {
            errors.push(
              `${prefix}.example.jp_ruby에 후리가나가 누락된 한자가 있습니다: ${bare.join('')}`
            );
          }
          errors.push(...detectKoreanPronunciation(jpRuby, `${prefix}.example.jp_ruby`));
        }

        if (typeof ko !== 'string' || !ko.trim()) {
          errors.push(`${prefix}.example.ko가 비어 있습니다.`);
        } else {
          errors.push(...detectKoreanPronunciation(ko, `${prefix}.example.ko`));
        }
      }
    });
  }

  // Validate quizzes
  if (!Array.isArray(data.quizzes) || data.quizzes.length !== 10) {
    errors.push(
      `quizzes는 정확히 10문항이어야 합니다. (현재: ${
        Array.isArray(data.quizzes) ? data.quizzes.length : 'not-array'
      })`
    );
  }

  const typeCounts = Object.fromEntries(REQUIRED_QUIZ_TYPES.map((t) => [t, 0]));
  const seenQuizIds = new Set();

  if (Array.isArray(data.quizzes)) {
    data.quizzes.forEach((quiz, idx) => {
      const prefix = `quizzes[${idx}]`;
      if (!quiz || typeof quiz !== 'object') {
        errors.push(`${prefix}: 객체가 아닙니다.`);
        return;
      }

      if (typeof quiz.id !== 'number' || !Number.isInteger(quiz.id)) {
        errors.push(`${prefix}.id는 정수여야 합니다.`);
      } else if (seenQuizIds.has(quiz.id)) {
        errors.push(`${prefix}.id 중복: ${quiz.id}`);
      } else {
        seenQuizIds.add(quiz.id);
      }

      if (!REQUIRED_QUIZ_TYPES.includes(quiz.type)) {
        errors.push(`${prefix}.type이 유효하지 않습니다: ${String(quiz.type)}`);
      } else {
        typeCounts[quiz.type] += 1;
      }

      const refWord = wordById.get(quiz.word_id);
      if (!refWord) {
        errors.push(`${prefix}.word_id(${String(quiz.word_id)})가 words에 존재하지 않습니다.`);
      } else {
        if (quiz.targetWord !== refWord.kanji) {
          errors.push(
            `${prefix}.targetWord(${String(quiz.targetWord)})가 word.kanji(${refWord.kanji})와 불일치합니다.`
          );
        }
        if (quiz.targetReading !== refWord.reading) {
          errors.push(
            `${prefix}.targetReading(${String(quiz.targetReading)})가 word.reading(${refWord.reading})과 불일치합니다.`
          );
        }
        if (quiz.targetMeaning !== refWord.meaning_ko) {
          errors.push(
            `${prefix}.targetMeaning(${String(quiz.targetMeaning)})가 word.meaning_ko(${refWord.meaning_ko})와 불일치합니다.`
          );
        }
      }

      if (typeof quiz.targetReading !== 'string' || !PURE_HIRAGANA_RE.test(quiz.targetReading)) {
        errors.push(
          `${prefix}.targetReading은 순수 히라가나여야 합니다. (현재: ${String(quiz.targetReading)})`
        );
      }

      if (typeof quiz.instruction_ko !== 'string' || !quiz.instruction_ko.trim()) {
        errors.push(`${prefix}.instruction_ko가 비어 있습니다.`);
      }
      if (typeof quiz.translation_ko !== 'string' || !quiz.translation_ko.trim()) {
        errors.push(`${prefix}.translation_ko가 비어 있습니다.`);
      } else {
        errors.push(
          ...detectKoreanPronunciation(quiz.translation_ko, `${prefix}.translation_ko`)
        );
      }
      if (typeof quiz.explanation_ko !== 'string' || !quiz.explanation_ko.trim()) {
        errors.push(`${prefix}.explanation_ko가 비어 있습니다.`);
      } else {
        errors.push(
          ...detectKoreanPronunciation(quiz.explanation_ko, `${prefix}.explanation_ko`)
        );
      }

      if (typeof quiz.prompt_ruby !== 'string' || !quiz.prompt_ruby.trim()) {
        errors.push(`${prefix}.prompt_ruby가 비어 있습니다.`);
      } else {
        if (HANGUL_ANY_RE.test(quiz.prompt_ruby)) {
          errors.push(`${prefix}.prompt_ruby에 한글이 포함되었습니다.`);
        }
        errors.push(...detectKoreanPronunciation(quiz.prompt_ruby, `${prefix}.prompt_ruby`));

        if (quiz.type === 'kanji_reading') {
          const underlineMatch = quiz.prompt_ruby.match(/<u>([\s\S]*?)<\/u>/);
          if (!underlineMatch) {
            errors.push(`${prefix}.prompt_ruby: kanji_reading 유형은 <u>한자</u> 밑줄이 필요합니다.`);
          } else {
            if (underlineMatch[1].includes('[') || underlineMatch[1].includes(']')) {
              errors.push(
                `${prefix}.prompt_ruby: kanji_reading의 <u>...</u> 안에는 후리가나([읽기])를 넣으면 안 됩니다.`
              );
            }
          }
          const outsideUnderline = quiz.prompt_ruby.replace(/<u>[\s\S]*?<\/u>/g, '');
          const bareOutside = findBareKanji(outsideUnderline);
          if (bareOutside.length > 0) {
            errors.push(
              `${prefix}.prompt_ruby: 밑줄 외 한자에 후리가나가 누락되었습니다: ${bareOutside.join('')}`
            );
          }
        } else {
          if (quiz.type === 'kanji_writing') {
            const underlineMatch = quiz.prompt_ruby.match(/<u>([\s\S]*?)<\/u>/);
            if (!underlineMatch) {
              errors.push(
                `${prefix}.prompt_ruby: kanji_writing 유형은 <u>히라가나</u> 밑줄이 필요합니다.`
              );
            } else if (!PURE_HIRAGANA_RE.test(underlineMatch[1])) {
              errors.push(
                `${prefix}.prompt_ruby: kanji_writing의 <u>...</u> 안은 순수 히라가나여야 합니다. (${underlineMatch[1]})`
              );
            }
          }
          const barePrompt = findBareKanji(quiz.prompt_ruby);
          if (barePrompt.length > 0) {
            errors.push(
              `${prefix}.prompt_ruby에 후리가나가 누락된 한자가 있습니다: ${barePrompt.join('')}`
            );
          }
        }
      }

      if (!Array.isArray(quiz.choices) || quiz.choices.length !== 4) {
        errors.push(`${prefix}.choices는 정확히 4개여야 합니다.`);
      } else {
        const uniqueChoices = new Set(quiz.choices);
        if (uniqueChoices.size !== 4) {
          errors.push(`${prefix}.choices에 중복된 보기가 있습니다.`);
        }
        quiz.choices.forEach((choice, cIdx) => {
          if (typeof choice !== 'string' || !choice.trim()) {
            errors.push(`${prefix}.choices[${cIdx}]가 비어 있습니다.`);
            return;
          }
          if (HANGUL_ANY_RE.test(choice)) {
            errors.push(`${prefix}.choices[${cIdx}]에 한글이 포함되었습니다.`);
          }
          errors.push(...detectKoreanPronunciation(choice, `${prefix}.choices[${cIdx}]`));

          if (quiz.type === 'kanji_reading' && !PURE_HIRAGANA_RE.test(choice)) {
            errors.push(
              `${prefix}.choices[${cIdx}]: kanji_reading 보기는 순수 히라가나여야 합니다. (${choice})`
            );
          } else if (quiz.type === 'kanji_writing' && (choice.includes('[') || choice.includes(']'))) {
            errors.push(
              `${prefix}.choices[${cIdx}]: kanji_writing 보기에 후리가나를 넣으면 안 됩니다. (${choice})`
            );
          } else if (
            quiz.type === 'context_usage' ||
            quiz.type === 'synonym' ||
            quiz.type === 'grammar_usage'
          ) {
            const bareChoice = findBareKanji(choice);
            if (bareChoice.length > 0) {
              errors.push(
                `${prefix}.choices[${cIdx}]에 후리가나가 누락된 한자가 있습니다: ${bareChoice.join('')}`
              );
            }
          }
        });
      }

      if (
        !Number.isInteger(quiz.answer_index) ||
        quiz.answer_index < 0 ||
        quiz.answer_index > 3
      ) {
        errors.push(
          `${prefix}.answer_index는 0~3 사이의 정수여야 합니다. (현재: ${String(quiz.answer_index)})`
        );
      }

      if (!Array.isArray(quiz.choice_details_ko) || quiz.choice_details_ko.length !== 4) {
        errors.push(`${prefix}.choice_details_ko는 정확히 4개여야 합니다.`);
      } else {
        quiz.choice_details_ko.forEach((detail, dIdx) => {
          if (typeof detail !== 'string' || !detail.trim()) {
            errors.push(`${prefix}.choice_details_ko[${dIdx}]가 비어 있습니다.`);
            return;
          }
          errors.push(
            ...detectKoreanPronunciation(detail, `${prefix}.choice_details_ko[${dIdx}]`)
          );
        });
      }
    });
  }

  for (const type of REQUIRED_QUIZ_TYPES) {
    if (typeCounts[type] !== 2) {
      errors.push(
        `퀴즈 유형 ${type}는 정확히 2문항이어야 합니다. (현재: ${typeCounts[type]})`
      );
    }
  }

  return errors;
}

export function buildPrompt({ nextDay, targetDate, studiedWords, previousErrors = [] }) {
  const padded = String(nextDay).padStart(3, '0');
  const feedbackBlock =
    previousErrors.length > 0
      ? `\n\n[이전 시도 검증 실패 항목 — 반드시 모두 수정해서 다시 출력하세요]\n${previousErrors
          .map((e, i) => `${i + 1}. ${e}`)
          .join('\n')}\n`
      : '';

  return `당신은 JLPT N3 전문 일본어 학습 콘텐츠 제작자입니다.
Day ${nextDay} (${targetDate}) 학습용 JSON 데이터 1개를 생성하세요.

[필수 규칙 — 단 하나도 위반 금지]
1. 출력은 오직 순수 JSON 객체 하나만 반환합니다. 마크다운 코드펜스(\`\`\`)나 추가 설명 금지.
2. 아래 기존 학습 단어 목록과 **단 한 단어도 중복되지 않는** 실용적인 JLPT N3 핵심 단어 10개를 하나의 일관된 생활/직장/사회 테마로 선정하세요:
${studiedWords.join(', ')}
3. **한글 발음 표기 절대 금지**: 일본어 발음을 한글(예: 아리가또, 타베루, 발음: 카이삿츠)로 절대 적지 마세요. 읽기는 반드시 히라가나 또는 후리가나로만 표기하세요.
4. **후리가나 표기 규칙**:
   - 모든 한자에는 \`漢[かん]字[じ]\` 형태(한자 바로 뒤 대괄호 히라가나)로 후리가나를 붙입니다. 숙자훈은 \`大人[おとな]\`, \`明日[あした]\`처럼 묶어서 표기합니다.
   - 예외 1: \`kanji_reading\` 문항의 \`prompt_ruby\` 안 \`<u>...</u>\` 대상 한자에는 절대 \`[읽기]\`를 넣지 마세요 (정답이 노출됨). 밑줄 바깥의 다른 한자에는 후리가나를 붙입니다.
   - 예외 2: \`kanji_writing\` 문항의 \`choices\`(4개 한자 보기)에는 후리가나를 넣지 마세요.
5. **신자체·어원 포인트**: 각 단어의 \`shinjitai_note\`에는 신자체/구자체 비교 또는 부수·어원 포인트를 한국어로 명확히 적습니다(한글 발음 표기 금지).
6. **퀴즈 10문항 구성**: 아래 5가지 유형을 각각 정확히 2문항씩(총 10문항), 오늘의 10개 단어를 중복 없이 1문항씩 출제합니다.
   - \`kanji_reading\` (2문항): 밑줄 한자 읽기, \`choices\`는 순수 히라가나 4개
   - \`kanji_writing\` (2문항): 밑줄 히라가나 한자 표기, \`choices\`는 한자 표기 4개(후리가나 없음)
   - \`context_usage\` (2문항): \`（　　）\` 빈칸 문맥 규정, 모든 한자 후리가나 포함
   - \`synonym\` (2문항): \`<u>...</u>\` 유의어/바꿔쓰기, 모든 한자 후리가나 포함
   - \`grammar_usage\` (2문항): 제시어가 바르게 쓰인 예문 고르기, 모든 한자 후리가나 포함

[JSON 스키마]
{
  "day": ${nextDay},
  "date": "${targetDate}",
  "title": "JLPT N3 Day ${nextDay} 복습 퀴즈",
  "theme": "한국어 테마명",
  "words": [
    {
      "id": "day${padded}-w01",
      "kanji": "한자단어",
      "ruby": "漢[かん]字[じ]...",
      "reading": "순수히라가나",
      "meaning_ko": "한국어 뜻",
      "shinjitai_note": "신자체/구자체 비교 또는 부수·어원 설명",
      "example": {
        "jp_ruby": "자연스러운 실전 일본어 예문(모든 한자에 후리가나).",
        "ko": "한국어 해석"
      }
    }
  ],
  "quizzes": [
    {
      "id": 1,
      "type": "kanji_reading | kanji_writing | context_usage | synonym | grammar_usage",
      "word_id": "day${padded}-w01",
      "targetWord": "words[i].kanji와 정확히 동일",
      "targetReading": "words[i].reading과 정확히 동일",
      "targetMeaning": "words[i].meaning_ko와 정확히 동일",
      "instruction_ko": "한국어 문제 지시문",
      "prompt_ruby": "문제 지문",
      "translation_ko": "한국어 번역",
      "choices": ["보기1", "보기2", "보기3", "보기4"],
      "answer_index": 0,
      "explanation_ko": "핵심 해설(한자에는 가능하면 후리가나 표기, 한글 발음 금지)",
      "choice_details_ko": ["보기1 해설", "보기2 해설", "보기3 해설", "보기4 해설"]
    }
  ]
}${feedbackBlock}`;
}

async function callGemini({ apiKey, model, prompt }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.7,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API HTTP ${response.status}: ${errText.slice(0, 500)}`);
  }

  const payload = await response.json();
  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!rawText) {
    throw new Error('Gemini API 응답에서 텍스트 콘텐츠를 찾지 못했습니다.');
  }

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  return JSON.parse(cleaned);
}

async function readJsonFile(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  return JSON.parse(content);
}

function parseCliArgs(argv) {
  const args = {
    validateOnly: null,
    dryRun: false,
    force: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--validate-only') {
      args.validateOnly = argv[i + 1] ?? '';
      i += 1;
    } else if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--force') {
      args.force = true;
    }
  }
  return args;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const indexData = await readJsonFile(INDEX_PATH);

  if (args.validateOnly !== null) {
    if (!args.validateOnly) {
      console.error('Error: --validate-only requires a file path.');
      process.exit(1);
    }
    const targetPath = path.resolve(ROOT_DIR, args.validateOnly);
    const dayData = await readJsonFile(targetPath);
    const alreadyInIndex = indexData.days.some((d) => d.day === dayData.day);
    const allowSelfWords = alreadyInIndex
      ? new Set((dayData.words ?? []).map((w) => w.kanji))
      : new Set();

    const errors = validateDayData(dayData, {
      studiedWords: indexData.studiedWords ?? [],
      allowSelfWords,
    });

    if (errors.length > 0) {
      console.error(`Validation FAILED for ${args.validateOnly} (${errors.length} error(s)):`);
      errors.forEach((err) => console.error(`  - ${err}`));
      process.exit(1);
    }
    console.log(
      `Validation PASSED: ${args.validateOnly} (Day ${dayData.day}, ${dayData.words.length} words, ${dayData.quizzes.length} quizzes)`
    );
    return;
  }

  const targetDate = process.env.TARGET_DATE?.trim() || getKstDateString();
  const rawModel = process.env.GEMINI_MODEL?.trim();
  const model =
    !rawModel || rawModel === 'gemini-2.5-flash'
      ? 'gemini-3.5-flash-lite'
      : rawModel;
  const maxRetries = Math.max(1, Number.parseInt(process.env.MAX_RETRIES ?? '3', 10) || 3);

  const existingForDate = indexData.days.find((d) => d.date === targetDate);
  if (existingForDate && !args.force) {
    console.log(
      `Already generated for ${targetDate} (Day ${existingForDate.day}: ${existingForDate.file}). Skipping.`
    );
    return;
  }

  const nextDay = (indexData.latestDay || 0) + 1;
  const paddedDay = String(nextDay).padStart(3, '0');
  const relativeFile = `data/day-${paddedDay}.json`;
  const outputPath = path.join(DATA_DIR, `day-${paddedDay}.json`);
  const studiedWords = Array.isArray(indexData.studiedWords) ? indexData.studiedWords : [];

  if (args.dryRun) {
    console.log('[DRY RUN] Daily generation plan:');
    console.log(`  - nextDay: ${nextDay}`);
    console.log(`  - targetDate (KST): ${targetDate}`);
    console.log(`  - model: ${model}`);
    console.log(`  - outputPath: public/${relativeFile}`);
    console.log(`  - excluded studiedWords: ${studiedWords.length}`);
    console.log(`  - maxRetries: ${maxRetries}`);
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY environment variable is required.');
    process.exit(1);
  }

  let previousErrors = [];
  let validData = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    console.log(
      `[Attempt ${attempt}/${maxRetries}] Generating Day ${nextDay} (${targetDate}) using ${model}...`
    );
    const prompt = buildPrompt({
      nextDay,
      targetDate,
      studiedWords,
      previousErrors,
    });

    let candidate;
    try {
      candidate = await callGemini({ apiKey, model, prompt });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  API/JSON error: ${msg}`);
      previousErrors = [`응답 파싱/호출 오류: ${msg}`];
      continue;
    }

    const errors = validateDayData(candidate, {
      expectedDay: nextDay,
      expectedDate: targetDate,
      studiedWords,
    });

    if (errors.length === 0) {
      validData = candidate;
      console.log(`  Validation PASSED on attempt ${attempt}!`);
      break;
    }

    console.warn(`  Validation failed (${errors.length} error(s)). Retrying...`);
    errors.forEach((e) => console.warn(`    - ${e}`));
    previousErrors = errors;
  }

  if (!validData) {
    console.error(`Failed to generate valid content after ${maxRetries} attempts.`);
    process.exit(1);
  }

  // Write day file and update index.json
  await fs.writeFile(outputPath, `${JSON.stringify(validData, null, 2)}\n`, 'utf8');

  const updatedStudiedSet = new Set(studiedWords);
  for (const w of validData.words) {
    updatedStudiedSet.add(w.kanji);
  }

  const updatedIndex = {
    latestDay: nextDay,
    days: [
      ...indexData.days,
      {
        day: nextDay,
        date: targetDate,
        file: relativeFile,
        theme: validData.theme,
        wordCount: validData.words.length,
        quizCount: validData.quizzes.length,
      },
    ],
    studiedWords: Array.from(updatedStudiedSet),
  };

  await fs.writeFile(INDEX_PATH, `${JSON.stringify(updatedIndex, null, 2)}\n`, 'utf8');
  console.log(
    `Saved public/${relativeFile} and updated public/data/index.json (total studiedWords: ${updatedIndex.studiedWords.length}).`
  );
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
