import type { DayIndexEntry } from '../types/study';

interface HeaderProps {
  day: number;
  date: string;
  theme: string;
  availableDays: DayIndexEntry[];
  onSelectDay: (day: number) => void;
}

export function Header({
  day,
  date,
  theme,
  availableDays,
  onSelectDay,
}: HeaderProps) {
  const hasMultipleDays = availableDays.length > 1;
  const sortedDays = [...availableDays].sort((a, b) => b.day - a.day);

  return (
    <header className="mb-4">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card-bg)] px-4 py-4 text-center shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
        <div className="mb-1.5 flex items-center justify-center gap-2">
          {hasMultipleDays ? (
            <label className="inline-flex items-center gap-1.5">
              <span className="sr-only">학습 회차 선택</span>
              <select
                value={day}
                onChange={(e) => onSelectDay(Number(e.target.value))}
                className="min-h-[44px] rounded-xl border border-[var(--primary)] bg-[var(--primary-light)] px-3 text-[0.84rem] font-bold text-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              >
                {sortedDays.map((entry) => (
                  <option key={entry.day} value={entry.day}>
                    Day {entry.day} ({entry.date})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--primary)] px-2.5 py-0.5 text-xs font-bold text-white">
                Day {day}
              </span>
              <span className="text-xs font-medium text-[var(--text-sub)]">{date}</span>
            </>
          )}
        </div>
        <h1 className="m-0 text-[1.18rem] font-bold text-[var(--text-main)] keep-all">
          JLPT N3 일일 학습 &amp; 복습 퀴즈
        </h1>
        <p className="mt-1 mb-0 text-[0.82rem] text-[var(--text-sub)] keep-all">
          테마: {theme} · 실전 5유형 (읽기·표기·문맥·유의어·용법)
        </p>
      </div>
    </header>
  );
}
