---
name: jlpt-content-spec
description: JLPT N3 일일 10단어 데이터, 5유형 퀴즈 JSON 스키마, Gemini 생성 프롬프트 또는 NotebookLM 내보내기 포맷을 작성하거나 수정할 때 사용합니다.
---

## Daily JSON Schema (`public/data/day-NNN.json`)
- `day`: number (e.g., 42)
- `date`: string (`YYYY-MM-DD`)
- `words`: exactly 10 items
  - `id`, `kanji`, `reading` (hiragana only), `meaning_ko`
  - `shinjitai_note`: string (신자체 특징·부수·어원 설명, 한국어 발음 표기 금지)
  - `example`: `{ jp_ruby: string, ko: string }` (`jp_ruby`는 `漢[かん]字[じ]` 형태 마크업 사용 후 `RubyText`에서 파싱)
- `quizzes`: 5 types (`kanji_reading`, `kanji_writing`, `context_usage`, `synonym`, `grammar_usage`), each with:
  - `id`, `type`, `prompt_ruby`, `choices` (4 items), `answer_index`, `explanation_ko`

## NotebookLM Export Template
- Header: `# JLPT N3 Day {day} 학습 및 퀴즈 결과 ({date})`
- Section 1: 점수 (`{correct}/{total}`) 및 오답 단어 목록 (원인·해설 포함)
- Section 2: 오늘의 단어 10개 요약표 (한자 / 요미가나 / 뜻 / 신자체 포인트)