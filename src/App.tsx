import { useCallback, useEffect, useMemo, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { OpeningSplash } from './components/OpeningSplash';
import { QuizView } from './components/QuizView';
import { ReviewStatsView } from './components/ReviewStatsView';
import { SrsReviewView } from './components/SrsReviewView';
import { WeeklyQuizView } from './components/WeeklyQuizView';
import { WordStudyView } from './components/WordStudyView';
import type {
  AccuracyLogMap,
  ActiveTab,
  ContentIndex,
  DayData,
  QuizResultRecord,
  SrsRating,
  SrsStateMap,
  TypeAccuracyMap,
  WeeklyIndex,
  WeeklyQuizData,
  WeeklyQuizResultRecord,
  WordItem,
} from './types/study';
import { getLocalToday, isCardDue } from './utils/srs';
import {
  applySrsReview,
  enqueueWrongWordsToSrs,
  loadAccuracyLog,
  loadCheckedWords,
  loadQuizHistory,
  loadSettings,
  loadSrsState,
  loadTypeAccuracy,
  recordQuizToAccuracyLog,
  recordQuizToTypeAccuracy,
  saveQuizResult,
  saveSettings,
  saveWeeklyResult,
  toggleCheckedWord,
  upsertWordToSrs,
} from './utils/storage';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('study');
  const [contentIndex, setContentIndex] = useState<ContentIndex | null>(null);
  const [dayData, setDayData] = useState<DayData | null>(null);
  const [recentDaysData, setRecentDaysData] = useState<DayData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [weeklyIndex, setWeeklyIndex] = useState<WeeklyIndex | null>(null);
  const [weeklyData, setWeeklyData] = useState<WeeklyQuizData | null>(null);
  const [isLoadingWeek, setIsLoadingWeek] = useState(false);

  const [showFurigana, setShowFurigana] = useState<boolean>(
    () => loadSettings().showFurigana
  );
  const [accuracyLog, setAccuracyLog] = useState<AccuracyLogMap>(() =>
    loadAccuracyLog()
  );
  const [typeAccuracy, setTypeAccuracy] = useState<TypeAccuracyMap>(() =>
    loadTypeAccuracy()
  );
  const [srsState, setSrsState] = useState<SrsStateMap>(() => loadSrsState());
  const [checkedWordIds, setCheckedWordIds] = useState<string[]>([]);
  const [latestResult, setLatestResult] = useState<QuizResultRecord | null>(
    () => loadQuizHistory()[0] ?? null
  );

  const loadDayByEntry = useCallback(async (filePath: string) => {
    const base = import.meta.env.BASE_URL;
    const dayRes = await fetch(`${base}${filePath}`);
    if (!dayRes.ok) {
      throw new Error(`회차 데이터를 불러오지 못했습니다. (HTTP ${dayRes.status})`);
    }
    return (await dayRes.json()) as DayData;
  }, []);

  const loadWeekByEntry = useCallback(async (filePath: string) => {
    const base = import.meta.env.BASE_URL;
    const weekRes = await fetch(`${base}${filePath}`);
    if (!weekRes.ok) {
      throw new Error(`주간 퀴즈 데이터를 불러오지 못했습니다. (HTTP ${weekRes.status})`);
    }
    return (await weekRes.json()) as WeeklyQuizData;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL;

    async function loadInitialContent() {
      try {
        setIsLoading(true);
        setLoadError(null);

        const indexRes = await fetch(`${base}data/index.json`);
        if (!indexRes.ok) {
          throw new Error(`인덱스 데이터를 불러오지 못했습니다. (HTTP ${indexRes.status})`);
        }
        const indexData = (await indexRes.json()) as ContentIndex;
        const latestEntry =
          indexData.days.find((d) => d.day === indexData.latestDay) ??
          indexData.days[indexData.days.length - 1];

        if (!latestEntry) {
          throw new Error('등록된 학습 회차 데이터가 없습니다.');
        }

        const loadedDay = await loadDayByEntry(latestEntry.file);

        // Preload up to 7 recent days for the "내 최근 오답 복습" quiz builder
        const recentEntries = indexData.days.slice(-7);
        const recentResults = await Promise.allSettled(
          recentEntries.map((entry) =>
            entry.day === loadedDay.day
              ? Promise.resolve(loadedDay)
              : loadDayByEntry(entry.file)
          )
        );
        const loadedRecent = recentResults
          .filter((r): r is PromiseFulfilledResult<DayData> => r.status === 'fulfilled')
          .map((r) => r.value);

        // Load weekly index & latest weekly quiz (non-fatal if absent)
        let loadedWeeklyIndex: WeeklyIndex | null = null;
        let loadedWeeklyData: WeeklyQuizData | null = null;
        try {
          const wIdxRes = await fetch(`${base}data/weekly/index.json`);
          if (wIdxRes.ok) {
            loadedWeeklyIndex = (await wIdxRes.json()) as WeeklyIndex;
            const latestWeek =
              loadedWeeklyIndex.weeks.find(
                (w) => w.week_id === loadedWeeklyIndex?.latestWeekId
              ) ?? loadedWeeklyIndex.weeks[loadedWeeklyIndex.weeks.length - 1];
            if (latestWeek) {
              loadedWeeklyData = await loadWeekByEntry(latestWeek.file);
            }
          }
        } catch {
          // Weekly data is optional; recent-wrong sub-mode remains available
        }

        if (!cancelled) {
          setContentIndex(indexData);
          setDayData(loadedDay);
          setRecentDaysData(loadedRecent);
          setCheckedWordIds(loadCheckedWords(loadedDay.day));
          setWeeklyIndex(loadedWeeklyIndex);
          setWeeklyData(loadedWeeklyData);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : '학습 데이터를 불러오는 중 오류가 발생했습니다.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitialContent();
    return () => {
      cancelled = true;
    };
  }, [loadDayByEntry, loadWeekByEntry]);

  const handleSelectDay = useCallback(
    async (targetDay: number) => {
      if (!contentIndex || dayData?.day === targetDay) return;
      const entry = contentIndex.days.find((d) => d.day === targetDay);
      if (!entry) return;
      try {
        setIsLoading(true);
        setLoadError(null);
        const loadedDay = await loadDayByEntry(entry.file);
        setDayData(loadedDay);
        setCheckedWordIds(loadCheckedWords(loadedDay.day));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : '선택한 회차를 불러오는 중 오류가 발생했습니다.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [contentIndex, dayData?.day, loadDayByEntry]
  );

  const handleSelectWeek = useCallback(
    async (weekId: string) => {
      if (!weeklyIndex || weeklyData?.week_id === weekId) return;
      const entry = weeklyIndex.weeks.find((w) => w.week_id === weekId);
      if (!entry) return;
      try {
        setIsLoadingWeek(true);
        const loaded = await loadWeekByEntry(entry.file);
        setWeeklyData(loaded);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        setWeeklyData(null);
      } finally {
        setIsLoadingWeek(false);
      }
    },
    [loadWeekByEntry, weeklyData?.week_id, weeklyIndex]
  );

  const wrongWordCount = useMemo(
    () => Object.values(accuracyLog).filter((entry) => entry.wrong > 0).length,
    [accuracyLog]
  );

  const srsDueCount = useMemo(() => {
    const today = getLocalToday();
    return Object.values(srsState).filter((card) => isCardDue(card, today)).length;
  }, [srsState]);

  const allRecentWords = useMemo(() => {
    const map = new Map<string, WordItem>();
    for (const d of recentDaysData) {
      for (const w of d.words) {
        map.set(w.kanji, w);
      }
    }
    return Array.from(map.values());
  }, [recentDaysData]);

  const handleToggleFurigana = useCallback(() => {
    setShowFurigana((prev) => {
      const next = !prev;
      saveSettings({ showFurigana: next });
      return next;
    });
  }, []);

  const handleToggleChecked = useCallback(
    (wordId: string) => {
      if (!dayData) return;
      const updated = toggleCheckedWord(dayData.day, wordId);
      setCheckedWordIds(updated);
    },
    [dayData]
  );

  const handleAddToSrs = useCallback((word: WordItem) => {
    const updated = upsertWordToSrs(word);
    setSrsState(updated);
  }, []);

  const handleReviewSrsCard = useCallback((word: string, rating: SrsRating) => {
    const updated = applySrsReview(word, rating);
    setSrsState(updated);
  }, []);

  const handleCompleteQuiz = useCallback(
    (record: QuizResultRecord) => {
      const updatedLog = recordQuizToAccuracyLog(record.day, record.items);
      const updatedType = recordQuizToTypeAccuracy(record.items);
      setAccuracyLog(updatedLog);
      setTypeAccuracy(updatedType);
      saveQuizResult(record);
      setLatestResult(record);
      if (dayData) {
        const updatedSrs = enqueueWrongWordsToSrs(record.items, dayData.words);
        setSrsState(updatedSrs);
      }
    },
    [dayData]
  );

  const handleCompleteWeeklyQuiz = useCallback(
    (record: WeeklyQuizResultRecord) => {
      const label =
        record.mode === 'official'
          ? `주간 복습 퀴즈 (${record.weekId})`
          : '최근 오답 복습';
      const updatedLog = recordQuizToAccuracyLog(label, record.items);
      const updatedType = recordQuizToTypeAccuracy(record.items);
      setAccuracyLog(updatedLog);
      setTypeAccuracy(updatedType);
      saveWeeklyResult(record);
      const updatedSrs = enqueueWrongWordsToSrs(record.items, allRecentWords);
      setSrsState(updatedSrs);
    },
    [allRecentWords]
  );

  const handleDataImported = useCallback(() => {
    setAccuracyLog(loadAccuracyLog());
    setTypeAccuracy(loadTypeAccuracy());
    setSrsState(loadSrsState());
    setShowFurigana(loadSettings().showFurigana);
    setLatestResult(loadQuizHistory()[0] ?? null);
    if (dayData) {
      setCheckedWordIds(loadCheckedWords(dayData.day));
    }
  }, [dayData]);

  const handleTabChange = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <>
      {showSplash && <OpeningSplash onFinish={() => setShowSplash(false)} />}
      <div className="mx-auto w-full max-w-[480px] px-3.5 pt-4 pb-24">
      {isLoading ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card-bg)] p-8 text-center shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
          <p className="m-0 text-[0.92rem] font-bold text-[var(--text-main)]">
            오늘의 JLPT N3 학습 데이터를 불러오는 중...
          </p>
        </div>
      ) : loadError || !dayData ? (
        <div className="rounded-2xl border border-[var(--wrong-border)] bg-[var(--wrong-bg)] p-6 text-center">
          <p className="m-0 text-[0.92rem] font-bold text-[var(--wrong-text)]">
            데이터를 불러오지 못했습니다.
          </p>
          <p className="mt-1.5 mb-0 text-[0.82rem] text-[#7f1d1d] wrap-safe">
            {loadError ?? '잠시 후 다시 시도해 주세요.'}
          </p>
        </div>
      ) : (
        <>
          <Header
            day={dayData.day}
            date={dayData.date}
            theme={dayData.theme}
            availableDays={contentIndex?.days ?? []}
            onSelectDay={handleSelectDay}
          />

          <main>
            {activeTab === 'study' && (
              <WordStudyView
                words={dayData.words}
                showFurigana={showFurigana}
                onToggleFurigana={handleToggleFurigana}
                checkedWordIds={checkedWordIds}
                onToggleChecked={handleToggleChecked}
                srsState={srsState}
                onAddToSrs={handleAddToSrs}
                onStartQuiz={() => handleTabChange('quiz')}
              />
            )}

            {activeTab === 'quiz' && (
              <QuizView
                key={dayData.day}
                dayData={dayData}
                accuracyLog={accuracyLog}
                onCompleteQuiz={handleCompleteQuiz}
                onGoToStats={() => handleTabChange('stats')}
              />
            )}

            {activeTab === 'weekly' && (
              <WeeklyQuizView
                weeklyIndex={weeklyIndex}
                weeklyData={weeklyData}
                isLoadingWeek={isLoadingWeek}
                onSelectWeek={handleSelectWeek}
                accuracyLog={accuracyLog}
                srsState={srsState}
                recentDays={recentDaysData}
                onCompleteWeeklyQuiz={handleCompleteWeeklyQuiz}
                onGoToStats={() => handleTabChange('stats')}
              />
            )}

            {activeTab === 'srs' && (
              <SrsReviewView
                srsState={srsState}
                onReviewCard={handleReviewSrsCard}
                onGoToQuiz={() => handleTabChange('quiz')}
              />
            )}

            {activeTab === 'stats' && (
              <ReviewStatsView
                accuracyLog={accuracyLog}
                typeAccuracy={typeAccuracy}
                latestResult={latestResult}
                onDataImported={handleDataImported}
              />
            )}
          </main>

          <BottomNav
            activeTab={activeTab}
            onTabChange={handleTabChange}
            checkedCount={checkedWordIds.length}
            totalWords={dayData.words.length}
            srsDueCount={srsDueCount}
            wrongWordCount={wrongWordCount}
          />
        </>
      )}
      </div>
    </>
  );
}
