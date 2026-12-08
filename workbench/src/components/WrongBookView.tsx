import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  AttemptRecord,
  CurriculumItem,
  ExerciseItem,
  MISTAKE_REASONS,
} from '../types';
import { ExerciseCard } from './ExerciseCard';

interface WrongBookViewProps {
  curriculum: CurriculumItem[];
  exercises: ExerciseItem[];
  attempts: Record<string, AttemptRecord>;
  theme: 'light' | 'dark';
  onUpdateAttempt: (exerciseId: string, updater: (prev: AttemptRecord) => AttemptRecord) => void;
  onJumpSection: (sectionId: string) => void;
}

type StatusFilter = 'active' | 'all' | 'mastered' | 'uncertain';

export const WrongBookView: React.FC<WrongBookViewProps> = ({
  curriculum,
  exercises,
  attempts,
  theme,
  onUpdateAttempt,
  onJumpSection,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [reasonFilter, setReasonFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [drillMode, setDrillMode] = useState<boolean>(false);
  const [drillIdx, setDrillIdx] = useState<number>(0);
  const [visibleLimit, setVisibleLimit] = useState<number>(20);

  const sectionTitles = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of curriculum) m[c.id] = c.title;
    return m;
  }, [curriculum]);

  const wrongItems = useMemo(() => {
    return exercises
      .filter((ex) => Boolean(attempts[ex.id]?.inWrongBook))
      .sort((a, b) => (attempts[b.id]?.wrongAddedAt || 0) - (attempts[a.id]?.wrongAddedAt || 0));
  }, [exercises, attempts]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let masteredCount = 0;
    let uncertainCount = 0;
    const reasonCounts: Record<string, number> = {};
    for (const ex of wrongItems) {
      const rec = attempts[ex.id];
      if (!rec) continue;
      if (rec.masteredAfterWrong) masteredCount++;
      else activeCount++;
      if (rec.status === 'uncertain' && !rec.masteredAfterWrong) uncertainCount++;
      if (rec.errorReason) {
        reasonCounts[rec.errorReason] = (reasonCounts[rec.errorReason] || 0) + 1;
      }
    }
    const topReason =
      Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '尚无归因记录';
    return {
      total: wrongItems.length,
      activeCount,
      masteredCount,
      uncertainCount,
      topReason,
    };
  }, [wrongItems, attempts]);

  const availableSections = useMemo(() => {
    const ids = new Set(wrongItems.map((e) => e.target_section));
    return curriculum.filter((c) => ids.has(c.id));
  }, [curriculum, wrongItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return wrongItems.filter((ex) => {
      const rec = attempts[ex.id];
      if (!rec) return false;
      if (statusFilter === 'active' && rec.masteredAfterWrong) return false;
      if (statusFilter === 'mastered' && !rec.masteredAfterWrong) return false;
      if (statusFilter === 'uncertain' && rec.status !== 'uncertain') return false;
      if (sectionFilter !== 'ALL' && ex.target_section !== sectionFilter) return false;
      if (reasonFilter !== 'ALL' && rec.errorReason !== reasonFilter) return false;
      if (q) {
        const hay = `${ex.id} ${ex.main_l_name} ${ex.stem_md} ${rec.note} ${rec.errorReason} ${ex.paper}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [wrongItems, attempts, statusFilter, sectionFilter, reasonFilter, searchQuery]);

  const shownWrongItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit]
  );

  const drillItem = filteredItems[Math.min(drillIdx, Math.max(0, filteredItems.length - 1))];

  if (drillMode && drillItem) {
    return (
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setDrillMode(false)}
              className="inline-flex items-center gap-1.5 fs-ui font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              返回列表
            </button>
            <h1 className="fs-section font-bold text-[var(--text-primary)] m-0">
              错题沉浸重刷队列
            </h1>
          </div>

          <div className="flex items-center gap-2.5 fs-ui tabular-nums text-[var(--text-secondary)]">
            <span>
              第 {Math.min(drillIdx + 1, filteredItems.length)} / {filteredItems.length} 题
            </span>
            <button
              type="button"
              disabled={drillIdx <= 0}
              onClick={() => setDrillIdx((i) => Math.max(0, i - 1))}
              className="p-1.5 rounded-md border border-[var(--border-subtle)] disabled:opacity-40 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={drillIdx >= filteredItems.length - 1}
              onClick={() => setDrillIdx((i) => Math.min(filteredItems.length - 1, i + 1))}
              className="p-1.5 rounded-md border border-[var(--border-subtle)] disabled:opacity-40 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] px-5 sm:px-7 rounded-lg">
          <ExerciseCard
            key={drillItem.id}
            exercise={drillItem}
            attempt={attempts[drillItem.id]}
            sectionTitles={sectionTitles}
            theme={theme}
            collapseReflection
            onUpdateAttempt={onUpdateAttempt}
            onJumpSection={onJumpSection}
            showSectionLink
          />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Asymmetric Diagnostic & Filter Rail */}
        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-[82px]">
          <div>
            <h1
              style={{ fontSize: 'var(--fs-display)', letterSpacing: '-0.025em' }}
              className="font-bold text-[var(--text-primary)] m-0 leading-tight"
            >
              错题本与复盘
            </h1>
            <p className="fs-body text-[var(--text-secondary)] mt-2 mb-0 max-w-[40ch]">
              追踪每道失分题的薄弱节点与卡壳原因，支持按章节与错因定向重刷。
            </p>
          </div>

          <button
            type="button"
            disabled={filteredItems.length === 0}
            onClick={() => {
              setDrillIdx(0);
              setDrillMode(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white fs-body font-medium ui-transition tactile-press cursor-pointer"
          >
            <Play className="w-4 h-4" />
            开始重刷队列（{filteredItems.length} 题）
          </button>

          {/* Editorial Typographic Ledger (No 4-box grid) */}
          <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] fs-ui">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">待攻克错题</span>
              <span className="font-bold tabular-nums text-[var(--danger)]">{stats.activeCount}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">已重刷掌握</span>
              <span className="font-bold tabular-nums text-[var(--success)]">{stats.masteredCount}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">累计错题归档</span>
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">{stats.total}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-secondary)] shrink-0">高频错因</span>
              <span className="font-medium text-[var(--text-primary)] truncate">{stats.topReason}</span>
            </div>
          </div>

          {/* Tonal Filter Controls */}
          <div className="bg-[var(--bg-subtle)] rounded-lg p-4 space-y-3">
            <div
              role="radiogroup"
              aria-label="错题状态筛选"
              className="grid grid-cols-2 gap-1 rounded-md bg-[var(--bg-surface)] p-1 border border-[var(--border-subtle)]"
            >
              {(
                [
                  ['active', `待攻克 ${stats.activeCount}`],
                  ['uncertain', `存疑 ${stats.uncertainCount}`],
                  ['mastered', `已攻克 ${stats.masteredCount}`],
                  ['all', `全部 ${stats.total}`],
                ] as [StatusFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={statusFilter === key}
                  onClick={() => setStatusFilter(key)}
                  className={`py-1.5 rounded fs-ui font-medium tabular-nums ui-transition cursor-pointer ${
                    statusFilter === key
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜题号、考点或复盘笔记..."
                className="w-full pl-9 pr-3 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] fs-ui text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-2">
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                aria-label="按章节筛选"
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 fs-ui text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="ALL">全部归属章节</option>
                {availableSections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>

              <select
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value)}
                aria-label="按错因筛选"
                className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 fs-ui text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="ALL">全部错因归类</option>
                {MISTAKE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </aside>

        {/* Right Editorial Ledger Sheet */}
        <section className="lg:col-span-8 bg-[var(--bg-surface)] px-5 sm:px-8 py-2 rounded-lg border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)]">
          {wrongItems.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <BookmarkCheck className="w-9 h-9 mx-auto text-[var(--text-muted)]" />
              <div className="fs-section font-semibold text-[var(--text-primary)]">
                暂无错题归档
              </div>
              <p className="fs-body text-[var(--text-secondary)] max-w-md mx-auto">
                随堂刷题点击「记入错题」或「存疑」后，题目与自写复盘笔记会立即汇集至此。
              </p>
              <button
                type="button"
                onClick={() => onJumpSection('2.5')}
                className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--accent)] text-white fs-ui font-medium hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                前往 2.5 逆矩阵随堂演练
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-14 text-center space-y-2.5">
              <div className="fs-section font-semibold text-[var(--text-primary)]">
                当前筛选下暂无错题
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSectionFilter('ALL');
                  setReasonFilter('ALL');
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1.5 fs-ui font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                重置全部筛选
              </button>
            </div>
          ) : (
            <div>
              {shownWrongItems.map((ex, idx) => (
                <ExerciseCard
                  key={ex.id}
                  exercise={ex}
                  attempt={attempts[ex.id]}
                  sectionTitles={sectionTitles}
                  theme={theme}
                  indexLabel={`#${idx + 1}`}
                  onUpdateAttempt={onUpdateAttempt}
                  onJumpSection={onJumpSection}
                  showSectionLink
                />
              ))}
              {shownWrongItems.length < filteredItems.length && (
                <div className="py-5 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 20)}
                    className="px-4 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] fs-ui text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    展开后续 20 道错题（剩余 {filteredItems.length - shownWrongItems.length} 题）
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
