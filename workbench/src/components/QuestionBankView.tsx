import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  AttemptRecord,
  CurriculumItem,
  ExerciseItem,
  normalizePdfChapter,
} from '../types';
import { ExerciseCard } from './ExerciseCard';

interface QuestionBankViewProps {
  curriculum: CurriculumItem[];
  exercises: ExerciseItem[];
  attempts: Record<string, AttemptRecord>;
  theme: 'light' | 'dark';
  onUpdateAttempt: (exerciseId: string, updater: (prev: AttemptRecord) => AttemptRecord) => void;
  onJumpSection: (sectionId: string) => void;
}

type GroupMode = 'target' | 'pdf';
type SynthesisFilter = 'all' | 'direct' | 'synthesis';
type StateFilter = 'all' | 'unseen' | 'correct' | 'wrongbook';

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  curriculum,
  exercises,
  attempts,
  theme,
  onUpdateAttempt,
  onJumpSection,
}) => {
  const [groupMode, setGroupMode] = useState<GroupMode>('target');
  const [selectedBucket, setSelectedBucket] = useState<string>('ALL');
  const [synthesisFilter, setSynthesisFilter] = useState<SynthesisFilter>('all');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(20);

  const sectionTitles = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of curriculum) m[c.id] = c.title;
    return m;
  }, [curriculum]);

  const buckets = useMemo(() => {
    if (groupMode === 'target') {
      return curriculum
        .filter((c) => c.totalCount > 0)
        .map((c) => ({
          key: c.id,
          label: c.title,
          count: c.totalCount,
          synthCount: c.synthesisCount,
        }));
    }
    const counts = new Map<string, { count: number; synth: number }>();
    for (const ex of exercises) {
      const k = normalizePdfChapter(ex.pdf_chapter);
      const cur = counts.get(k) ?? { count: 0, synth: 0 };
      cur.count++;
      if (ex.is_synthesis) cur.synth++;
      counts.set(k, cur);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'))
      .map(([key, val]) => ({
        key,
        label: key,
        count: val.count,
        synthCount: val.synth,
      }));
  }, [groupMode, curriculum, exercises]);

  const exSearchIndex = useMemo(() => {
    const m = new Map<string, string>();
    for (const ex of exercises) {
      m.set(
        ex.id,
        `${ex.id} ${ex.main_l_name} ${ex.ex_tags} ${ex.stem_md} ${ex.paper} ${ex.target_section} ${ex.pdf_chapter}`.toLowerCase()
      );
    }
    return m;
  }, [exercises]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (selectedBucket !== 'ALL') {
        const key =
          groupMode === 'target' ? ex.target_section : normalizePdfChapter(ex.pdf_chapter);
        if (key !== selectedBucket) return false;
      }
      if (synthesisFilter === 'direct' && ex.is_synthesis) return false;
      if (synthesisFilter === 'synthesis' && !ex.is_synthesis) return false;

      const rec = attempts[ex.id];
      if (stateFilter === 'unseen' && rec && rec.status !== 'unseen') return false;
      if (stateFilter === 'correct' && rec?.status !== 'correct') return false;
      if (stateFilter === 'wrongbook' && (!rec || !rec.inWrongBook || rec.masteredAfterWrong))
        return false;

      if (q && !(exSearchIndex.get(ex.id) ?? '').includes(q)) {
        return false;
      }
      return true;
    });
  }, [exercises, exSearchIndex, selectedBucket, groupMode, synthesisFilter, stateFilter, attempts, searchQuery]);

  const shown = filtered.slice(0, visibleLimit);

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      {/* Direct Opening Heading + Segmented Grouping Switch */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
        <div>
          <h1
            style={{ fontSize: 'var(--fs-display)', letterSpacing: '-0.025em' }}
            className="font-bold text-[var(--text-primary)] m-0 leading-tight"
          >
            真题依赖检索与分类对照
          </h1>
          <p className="fs-body text-[var(--text-secondary)] mt-1.5 mb-0">
            对比查看「教材先修重排章节」与「原习题册章节」，所有跨章题严格解锁于全部前置考点之后。
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="题库分类视角"
          className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]"
        >
          <button
            type="button"
            role="radio"
            aria-checked={groupMode === 'target'}
            onClick={() => {
              setGroupMode('target');
              setSelectedBucket('ALL');
              setVisibleLimit(20);
            }}
            className={`px-3.5 py-1.5 rounded-md fs-ui font-medium ui-transition cursor-pointer ${
              groupMode === 'target'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            按教材新归属章节
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={groupMode === 'pdf'}
            onClick={() => {
              setGroupMode('pdf');
              setSelectedBucket('ALL');
              setVisibleLimit(20);
            }}
            className={`px-3.5 py-1.5 rounded-md fs-ui font-medium ui-transition cursor-pointer ${
              groupMode === 'pdf'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            按原 PDF 习题册章节
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Clean Vertical Index Rail (No Nested Cage) */}
        <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-[82px]">
          <div className="max-h-[72dvh] overflow-y-auto divide-y divide-[var(--border-subtle)] pr-2">
            <button
              type="button"
              onClick={() => {
                setSelectedBucket('ALL');
                setVisibleLimit(20);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-left fs-ui border-l-2 ui-transition cursor-pointer ${
                selectedBucket === 'ALL'
                  ? 'border-l-[var(--accent)] text-[var(--accent)] font-semibold bg-[var(--accent-soft)]'
                  : 'border-l-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <span>全部收录真题</span>
              <span className="tabular-nums">{exercises.length}</span>
            </button>

            {buckets.map((b) => {
              const active = selectedBucket === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => {
                    setSelectedBucket(b.key);
                    setVisibleLimit(20);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left fs-ui border-l-2 ui-transition cursor-pointer ${
                    active
                      ? 'border-l-[var(--accent)] text-[var(--accent)] font-semibold bg-[var(--accent-soft)]'
                      : 'border-l-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="truncate">{b.label}</span>
                  <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                    {b.count}
                    {b.synthCount > 0 ? ` (${b.synthCount}综)` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Filter Strip + Exercise Paper Sheet */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-5">
          <div className="bg-[var(--bg-subtle)] rounded-lg p-3.5 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(20);
                }}
                placeholder="搜题号（如 5.2.15）、知识点、年份或公式关键词..."
                className="w-full pl-9 pr-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] fs-ui text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={synthesisFilter}
                aria-label="题型筛选"
                onChange={(e) => {
                  setSynthesisFilter(e.target.value as SynthesisFilter);
                  setVisibleLimit(20);
                }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 fs-ui text-[var(--text-primary)]"
              >
                <option value="all">全部题型</option>
                <option value="direct">仅当前本讲直达题</option>
                <option value="synthesis">仅跨章综合解锁题</option>
              </select>

              <select
                value={stateFilter}
                aria-label="掌握状态筛选"
                onChange={(e) => {
                  setStateFilter(e.target.value as StateFilter);
                  setVisibleLimit(20);
                }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 fs-ui text-[var(--text-primary)]"
              >
                <option value="all">全部状态</option>
                <option value="unseen">仅看未做</option>
                <option value="correct">仅看已掌握</option>
                <option value="wrongbook">待攻克错题</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 fs-ui text-[var(--text-secondary)]">
            <span className="tabular-nums">
              共筛选出 <strong className="text-[var(--text-primary)]">{filtered.length}</strong> 道真题
              {shown.length < filtered.length ? `，当前显示前 ${shown.length} 题` : ''}
            </span>
            {groupMode === 'target' && selectedBucket !== 'ALL' && (
              <button
                type="button"
                onClick={() => onJumpSection(selectedBucket)}
                className="text-[var(--accent)] font-medium hover:underline cursor-pointer"
              >
                去阅读「{sectionTitles[selectedBucket]}」讲义
              </button>
            )}
          </div>

          <div className="bg-[var(--bg-surface)] px-5 sm:px-8 py-2 rounded-lg border-t border-[var(--border-subtle)]">
            {shown.map((ex, i) => (
              <ExerciseCard
                key={ex.id}
                exercise={ex}
                attempt={attempts[ex.id]}
                sectionTitles={sectionTitles}
                theme={theme}
                indexLabel={`#${i + 1}`}
                onUpdateAttempt={onUpdateAttempt}
                onJumpSection={onJumpSection}
                showSectionLink
              />
            ))}
          </div>

          {shown.length < filtered.length && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 20)}
                className="px-5 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] fs-ui font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                展开后续 20 题（剩余 {filtered.length - shown.length} 题）
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
