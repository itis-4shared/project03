export type QuizType =
  | 'kanji_reading'
  | 'kanji_writing'
  | 'context_usage'
  | 'synonym'
  | 'grammar_usage';

export const QUIZ_TYPES: readonly QuizType[] = [
  'kanji_reading',
  'kanji_writing',
  'context_usage',
  'synonym',
  'grammar_usage',
];

export const QUIZ_TYPE_LABELS: Record<QuizType, string> = {
  kanji_reading: '유형 1 · 한자 읽기',
  kanji_writing: '유형 2 · 한자 표기',
  context_usage: '유형 3 · 문맥 규정',
  synonym: '유형 4 · 유의어',
  grammar_usage: '유형 5 · 용법',
};

export const QUIZ_TYPE_SHORT_LABELS: Record<QuizType, string> = {
  kanji_reading: '한자 읽기',
  kanji_writing: '한자 표기',
  context_usage: '문맥 규정',
  synonym: '유의어',
  grammar_usage: '용법',
};

export interface WordExample {
  jp_ruby: string;
  ko: string;
}

export type KanjiFormation = '상형자' | '지사자' | '회의자' | '형성자' | (string & {});

export interface KanjiDetail {
  char: string;
  hun_eum: string;
  radical: string;
  formation: KanjiFormation;
  breakdown: string;
  shinjitai?: string;
}

export interface WordItem {
  id: string;
  kanji: string;
  ruby: string;
  reading: string;
  meaning_ko: string;
  shinjitai_note: string;
  kanji_details?: KanjiDetail[];
  example: WordExample;
}

export interface QuizItem {
  id: number;
  type: QuizType;
  word_id: string;
  targetWord: string;
  targetReading: string;
  targetMeaning: string;
  instruction_ko: string;
  prompt_ruby: string;
  translation_ko: string;
  choices: string[];
  answer_index: number;
  explanation_ko: string;
  choice_details_ko: string[];
}

export interface DayData {
  day: number;
  date: string;
  title: string;
  theme: string;
  words: WordItem[];
  quizzes: QuizItem[];
}

export interface DayIndexEntry {
  day: number;
  date: string;
  file: string;
  theme: string;
  wordCount: number;
  quizCount: number;
}

export interface ContentIndex {
  latestDay: number;
  days: DayIndexEntry[];
  studiedWords: string[];
}

export interface WeeklyQuizItem {
  id: number;
  type: QuizType;
  target_word_id: string;
  targetWord: string;
  targetReading: string;
  targetMeaning: string;
  instruction_ko: string;
  prompt_ruby: string;
  choices: string[];
  answer_index: number;
  translation_ko: string;
  explanation_ko: string;
  choice_details_ko?: string[];
}

export interface WeeklyQuizData {
  week_id: string;
  date: string;
  title: string;
  source_days: number[];
  quizzes: WeeklyQuizItem[];
}

export interface WeeklyIndexEntry {
  week_id: string;
  date: string;
  file: string;
  source_days: number[];
  title: string;
  quizCount: number;
}

export interface WeeklyIndex {
  latestWeekId: string;
  weeks: WeeklyIndexEntry[];
}

export interface AccuracyLogEntry {
  word: string;
  reading: string;
  meaning: string;
  attempts: number;
  correct: number;
  wrong: number;
  lastDate: string;
  note?: string;
}

export type AccuracyLogMap = Record<string, AccuracyLogEntry>;

export interface TypeAccuracyEntry {
  attempts: number;
  correct: number;
  wrong: number;
  lastDate: string | null;
}

export type TypeAccuracyMap = Record<QuizType, TypeAccuracyEntry>;

export interface QuizResultItem {
  quizId: number;
  type: QuizType;
  targetWord: string;
  targetReading: string;
  targetMeaning: string;
  selectedText: string;
  correctText: string;
  isCorrect: boolean;
  explanation_ko: string;
}

export interface QuizResultRecord {
  day: number;
  date: string;
  completedAt: string;
  correctCount: number;
  totalCount: number;
  missedWordIds: string[];
  items: QuizResultItem[];
}

export type WeeklyQuizMode = 'official' | 'recent_wrong';

export interface WeeklyQuizResultRecord {
  weekId: string;
  date: string;
  sourceDays: number[];
  mode: WeeklyQuizMode;
  completedAt: string;
  correctCount: number;
  totalCount: number;
  items: QuizResultItem[];
}

export interface UserSettings {
  showFurigana: boolean;
}

export type SrsRating = 'again' | 'good' | 'easy';

export interface SrsCardState {
  word: string;
  ruby?: string;
  reading: string;
  meaning: string;
  shinjitaiNote?: string;
  exampleJpRuby?: string;
  exampleKo?: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  dueDate: string;
  lastReviewedDate: string | null;
}

export type SrsStateMap = Record<string, SrsCardState>;

export type ActiveTab = 'study' | 'quiz' | 'weekly' | 'srs' | 'stats';
