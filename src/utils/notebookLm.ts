import {
  QUIZ_TYPE_LABELS,
  type DayData,
  type QuizResultItem,
} from '../types/study';
import { stripRubyMarkup } from './rubyParser';
import { getTodayDateString } from './storage';

function plainText(input: string): string {
  return input
    .replace(/<\/?u>/g, '')
    .replace(/([\u4E00-\u9FFF\u3400-\u4DBF々ヶ〆〇]+)\[[^\[\]\n]+\]/g, '$1');
}

export function buildOneLineSyncText(
  dayData: DayData,
  results: QuizResultItem[],
  dateString = getTodayDateString()
): string {
  const summaryParts = results.map(
    (item) =>
      `${item.targetWord}(${item.targetReading}/${item.targetMeaning}): ${
        item.isCorrect ? 'O' : 'X'
      }`
  );
  return `노트북 정답률 기록 업데이트해줘 [${dateString} ${dayData.title}] ${summaryParts.join(', ')}`;
}

export function buildNotebookLmMarkdown(
  dayData: DayData,
  results: QuizResultItem[],
  dateString = getTodayDateString()
): string {
  const correctCount = results.filter((r) => r.isCorrect).length;
  const totalCount = results.length;
  const accuracyPct =
    totalCount > 0 ? ((correctCount / totalCount) * 100).toFixed(1) : '0.0';
  const missed = results.filter((r) => !r.isCorrect);

  const lines: string[] = [
    `# JLPT N3 Day ${dayData.day} 학습 및 퀴즈 결과 (${dateString})`,
    '',
    '## 1. 퀴즈 결과 및 오답 노트',
    `- **점수**: ${correctCount}/${totalCount} (${accuracyPct}%)`,
    `- **주제**: ${dayData.theme}`,
    '',
  ];

  if (missed.length === 0) {
    lines.push('- 전 문항 정답! 오답이 없습니다.');
  } else {
    lines.push('### 오답 단어 목록');
    for (const item of missed) {
      lines.push(
        `- **${item.targetWord} (${item.targetReading})** — ${item.targetMeaning} [${QUIZ_TYPE_LABELS[item.type]}]`
      );
      lines.push(
        `  - 내 선택: ${plainText(item.selectedText)} / 정답: ${plainText(item.correctText)}`
      );
      lines.push(`  - 해설: ${stripRubyMarkup(item.explanation_ko)}`);
    }
  }

  lines.push('', '## 2. 오늘의 단어 10개 요약표', '');
  lines.push('| 한자 | 요미가나 | 뜻 | 신자체·어원 포인트 |');
  lines.push('| --- | --- | --- | --- |');
  for (const w of dayData.words) {
    const cleanNote = w.shinjitai_note.replace(/\|/g, '\\|');
    lines.push(`| ${w.kanji} | ${w.reading} | ${w.meaning_ko} | ${cleanNote} |`);
  }

  lines.push(
    '',
    '## 3. 정답률 기록 동기화',
    buildOneLineSyncText(dayData, results, dateString)
  );

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
