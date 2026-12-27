import type { ActiveTab, DayIndexEntry } from '../types/study';

interface HeaderProps {
  day: number;
  date: string;
  theme: string;
  availableDays: DayIndexEntry[];
  onSelectDay: (day: number) => void;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  srsDueCount: number;
  wrongWordCount: number;
  checkedCount: number;
  totalWords: number;
}

export function Header({
  day,
  date,
  theme,
  availableDays,
  onSelectDay,
  activeTab,
  onTabChange,
  srsDueCount,
  wrongWordCount,
  checkedCount,
  totalWords,
}: HeaderProps) {
  const tabs: Array<{ id: ActiveTab; label: string; badge?: string; alertBadge?: boolean }> = [
    {
      id: 'study',
      label: '단어',
      badge: `${checkedCount}/${totalWords}`,
    },
    {
      id: 'quiz',
      label: '퀴즈',
    },
    {
      id: 'srs',
      label: 'SRS 복습',
      badge: srsDueCount > 0 ? String(srsDueCount) : undefined,
      alertBadge: srsDueCount > 0,
    },
    {
      id: 'stats',
      label: '오답·통계',
      badge: wrongWordCount > 0 ? String(wrongWordCount) : undefined,
      alertBadge: wrongWordCount > 0,
    },
  ];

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

      <nav
        aria-label="학습 메뉴"
        className="mt-3 grid grid-cols-4 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--card-bg)] p-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.04)]"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[46px] w-full min-w-0 flex-col items-center justify-center rounded-xl px-1 py-1.5 text-[0.76rem] font-bold transition-colors ${
                isActive
                  ? 'bg-[var(--primary)] text-white shadow-sm'
                  : 'bg-transparent text-[var(--text-sub)] hover:bg-[#f1f5f9] hover:text-[var(--text-main)]'
              }`}
            >
              <span className="leading-tight whitespace-nowrap">{tab.label}</span>
              {tab.badge && (
                <span
                  className={`mt-0.5 inline-flex items-center rounded-full px-1.5 py-0 text-[0.66rem] font-bold leading-4 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : tab.alertBadge
                        ? 'bg-[var(--wrong-bg)] text-[var(--wrong-text)]'
                        : 'bg-[#f1f5f9] text-[#475569]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
