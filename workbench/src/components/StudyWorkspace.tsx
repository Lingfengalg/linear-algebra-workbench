import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import {
  AttemptRecord,
  ChapterBundle,
  ChapterStatus,
  CurriculumItem,
} from '../types';
import { renderInlineMathHtml } from '../lib/markdown';
import { ExerciseCard } from './ExerciseCard';
import { MathMarkdown, MathMarkdownHandle } from './MathMarkdown';

interface StudyWorkspaceProps {
  curriculum: CurriculumItem[];
  activeChapterId: string;
  bundle: ChapterBundle | null;
  loading: boolean;
  loadError: string;
  chapterStatus: Record<string, ChapterStatus>;
  attempts: Record<string, AttemptRecord>;
  theme: 'light' | 'dark';
  sidebarOpen: boolean;
  practiceOpen: boolean;
  practiceWidth: number;
  onToggleSidebar: () => void;
  onTogglePractice: () => void;
  onResizePractice: (nextWidth: number) => void;
  onSelectChapter: (sectionId: string) => void;
  onToggleChapterDone: (sectionId: string) => void;
  onUpdateAttempt: (exerciseId: string, updater: (prev: AttemptRecord) => AttemptRecord) => void;
}

type PracticeTab = 'all' | 'direct' | 'synthesis' | 'wrong';
type MobileTab = 'read' | 'practice';

export const StudyWorkspace: React.FC<StudyWorkspaceProps> = ({
  curriculum,
  activeChapterId,
  bundle,
  loading,
  loadError,
  chapterStatus,
  attempts,
  theme,
  sidebarOpen,
  practiceOpen,
  practiceWidth,
  onToggleSidebar,
  onTogglePractice,
  onResizePractice,
  onSelectChapter,
  onToggleChapterDone,
  onUpdateAttempt,
}) => {
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const practiceScrollRef = useRef<HTMLDivElement>(null);
  const practiceSentinelRef = useRef<HTMLDivElement>(null);
  const practiceAsideRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const markdownRef = useRef<MathMarkdownHandle>(null);
  const draggingRef = useRef<boolean>(false);
  const liveWidthRef = useRef<number>(practiceWidth);
  const lastScrolledRef = useRef<boolean>(false);
  const [practiceTab, setPracticeTab] = useState<PracticeTab>('all');
  const [mobileTab, setMobileTab] = useState<MobileTab>('read');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [tocOpen, setTocOpen] = useState<boolean>(true);
  const [unlocksExpanded, setUnlocksExpanded] = useState<boolean>(false);
  const [visibleExLimit, setVisibleExLimit] = useState<number>(14);

  const sectionTitles = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of curriculum) m[c.id] = c.title;
    return m;
  }, [curriculum]);

  const renderedToc = useMemo(() => {
    return (bundle?.toc ?? []).map((item) => ({
      ...item,
      html: renderInlineMathHtml(item.text),
    }));
  }, [bundle?.toc]);

  const groupedCurriculum = useMemo(() => {
    const groups: { name: string; items: CurriculumItem[] }[] = [];
    for (const item of curriculum) {
      let g = groups.find((x) => x.name === item.group);
      if (!g) {
        g = { name: item.group, items: [] };
        groups.push(g);
      }
      g.items.push(item);
    }
    return groups;
  }, [curriculum]);

  useEffect(() => {
    setPracticeTab('all');
    setMobileTab('read');
    setUnlocksExpanded(false);
    setVisibleExLimit(14);
    lastScrolledRef.current = false;
    if (toolbarRef.current) {
      toolbarRef.current.classList.remove('border-[var(--border-subtle)]');
      toolbarRef.current.classList.add('border-transparent');
    }
    readerScrollRef.current?.scrollTo({ top: 0 });
    practiceScrollRef.current?.scrollTo({ top: 0 });
  }, [activeChapterId]);

  useEffect(() => {
    setVisibleExLimit(14);
  }, [practiceTab]);

  useEffect(() => {
    liveWidthRef.current = practiceWidth;
  }, [practiceWidth]);

  useEffect(() => {
    let rafId: number | null = null;
    const handleMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const w = Math.max(360, Math.min(680, window.innerWidth - e.clientX));
      liveWidthRef.current = w;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          practiceAsideRef.current?.style.setProperty('--practice-w', `${liveWidthRef.current}px`);
        });
      }
    };
    const handleUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      onResizePractice(liveWidthRef.current);
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [onResizePractice]);

  const startResize = () => {
    draggingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const exercises = bundle?.exercises ?? [];
  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (practiceTab === 'direct') return !ex.is_synthesis;
      if (practiceTab === 'synthesis') return ex.is_synthesis;
      if (practiceTab === 'wrong') {
        const r = attempts[ex.id];
        return Boolean(r?.inWrongBook && !r.masteredAfterWrong);
      }
      return true;
    });
  }, [exercises, practiceTab, attempts]);

  const exerciseStats = useMemo(() => {
    let done = 0;
    let synth = 0;
    let wrong = 0;
    for (const ex of exercises) {
      const r = attempts[ex.id];
      if (r?.status === 'correct') done++;
      if (ex.is_synthesis) synth++;
      if (r?.inWrongBook && !r.masteredAfterWrong) wrong++;
    }
    return { total: exercises.length, done, synth, direct: exercises.length - synth, wrong };
  }, [exercises, attempts]);

  const scrollToHeading = (tocIdx: number) => {
    setMobileDrawerOpen(false);
    setMobileTab('read');
    window.requestAnimationFrame(() => {
      markdownRef.current?.scrollToHeading(tocIdx);
    });
  };

  const shownExercises = useMemo(() => {
    return filteredExercises.slice(0, visibleExLimit);
  }, [filteredExercises, visibleExLimit]);

  useEffect(() => {
    const sentinel = practiceSentinelRef.current;
    const root = practiceScrollRef.current;
    if (!sentinel || visibleExLimit >= filteredExercises.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleExLimit((n) => n + 14);
        }
      },
      { root, rootMargin: '400px 0px', threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleExLimit, filteredExercises.length, activeChapterId, practiceTab, practiceOpen, mobileTab]);

  const prevInfo = bundle?.prevId ? curriculum.find((c) => c.id === bundle.prevId) : null;
  const nextInfo = bundle?.nextId ? curriculum.find((c) => c.id === bundle.nextId) : null;
  const isDone = chapterStatus[activeChapterId] === 'done';

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[var(--bg-surface)]">
      {/* Current Section TOC */}
      {bundle && bundle.toc.length > 0 && (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70">
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            className="w-full px-4 py-2.5 flex items-center justify-between fs-ui font-semibold text-[var(--text-primary)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <List className="w-4 h-4 text-[var(--accent)]" />
              本讲大纲
              <span className="tabular-nums text-[var(--text-muted)] font-normal">
                {bundle.toc.length}
              </span>
            </span>
            {tocOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          {tocOpen && (
            <div className="max-h-52 overflow-y-auto px-2.5 pb-2.5 space-y-0.5">
              {renderedToc.map((item, idx) => (
                <button
                  key={`${item.text}-${idx}`}
                  type="button"
                  onClick={() => scrollToHeading(idx)}
                  className={`w-full text-left rounded py-1 px-2 fs-ui text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] truncate cursor-pointer ui-transition ${
                    item.level === 3 ? 'pl-5 text-[var(--text-muted)]' : 'font-medium'
                  }`}
                  title={item.text}
                  dangerouslySetInnerHTML={{ __html: item.html }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full 32-Section Curriculum Index */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {groupedCurriculum.map((grp) => (
          <div key={grp.name}>
            <div className="px-2 pb-1 fs-ui font-semibold text-[var(--text-muted)]">
              {grp.name}
            </div>
            <div className="space-y-0.5">
              {grp.items.map((item) => {
                const active = item.id === activeChapterId;
                const st = chapterStatus[item.id] || 'unread';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectChapter(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left fs-ui border-l-2 ui-transition cursor-pointer ${
                      active
                        ? 'border-l-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'border-l-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          st === 'done'
                            ? 'text-[var(--success)]'
                            : active
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--border-strong)]'
                        }`}
                      />
                      <span className="truncate">{item.title}</span>
                    </span>
                    {item.totalCount > 0 && (
                      <span className="shrink-0 tabular-nums fs-ui text-[var(--text-muted)]">
                        {item.totalCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const practicePanelContent = (
    <div className="h-full flex flex-col bg-[var(--bg-surface)]">
      {/* Clean Underline Header + Practice Filter Tabs */}
      <div className="px-5 pt-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex items-baseline gap-2.5">
            <span className="fs-section font-bold text-[var(--text-primary)]">随堂真题</span>
            <span className="fs-ui text-[var(--text-muted)] tabular-nums">
              已掌握 {exerciseStats.done} / {exerciseStats.total}
            </span>
          </div>
          <button
            type="button"
            onClick={onTogglePractice}
            className="hidden lg:inline-flex items-center p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            title="收起右侧练习区"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        </div>

        {exerciseStats.total > 0 && (
          <div role="tablist" aria-label="本讲习题分组" className="flex items-center gap-5 -mb-px">
            {(
              [
                ['all', `全部 ${exerciseStats.total}`],
                ['direct', `直达 ${exerciseStats.direct}`],
                ['synthesis', `综合 ${exerciseStats.synth}`],
                ['wrong', `错题 ${exerciseStats.wrong}`],
              ] as [PracticeTab, string][]
            )
              .filter(([k]) => (k === 'synthesis' ? exerciseStats.synth > 0 : true))
              .map(([key, label]) => {
                const active = practiceTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPracticeTab(key)}
                    className={`py-2 fs-ui font-medium border-b-2 tabular-nums ui-transition cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] text-[var(--accent)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {/* Hairline-Separated Exercise Ledger */}
      <div ref={practiceScrollRef} className="flex-1 overflow-y-auto px-5">
        {loading ? (
          <div className="py-12 text-center fs-ui text-[var(--text-muted)]">正在加载随堂真题...</div>
        ) : filteredExercises.length > 0 ? (
          <div>
            {shownExercises.map((ex, i) => (
              <ExerciseCard
                key={ex.id}
                exercise={ex}
                attempt={attempts[ex.id]}
                sectionTitles={sectionTitles}
                theme={theme}
                indexLabel={`#${i + 1}`}
                onUpdateAttempt={onUpdateAttempt}
                onJumpSection={onSelectChapter}
              />
            ))}
            {shownExercises.length < filteredExercises.length && (
              <div ref={practiceSentinelRef} className="py-5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleExLimit((n) => n + 14)}
                  className="px-4 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] fs-ui text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  展开更多随堂真题（剩余 {filteredExercises.length - shownExercises.length} 题）
                </button>
              </div>
            )}
          </div>
        ) : exerciseStats.total > 0 ? (
          <div className="py-10 text-center fs-ui text-[var(--text-secondary)]">
            当前分组暂无待处理题目。
          </div>
        ) : (
          <div className="py-8 space-y-4">
            <div className="fs-section font-semibold text-[var(--text-primary)]">
              概念建构章节，配合正文原题演练
            </div>
            <p className="fs-body text-[var(--text-secondary)] m-0">
              涉及后续行列式或特征值工具的真题已按先修依赖自动后置，避免未学先算。阅读完正文与文末原题后，可随时预览下方解锁的后续综合题：
            </p>
            {bundle && bundle.futureUnlocks.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                {bundle.futureUnlocks.slice(0, 8).map((u) => (
                  <button
                    key={`${u.id}-${u.target_section}`}
                    type="button"
                    onClick={() => onSelectChapter(u.target_section)}
                    className="w-full flex items-center justify-between gap-2 py-2.5 text-left fs-ui hover:text-[var(--accent)] cursor-pointer ui-transition"
                  >
                    <span className="truncate text-[var(--text-primary)]">
                      <span className="font-semibold tabular-nums mr-2">{u.id}</span>
                      {u.main_l_name}
                    </span>
                    <span className="shrink-0 text-[var(--accent)] font-medium tabular-nums">
                      前往 {u.target_section}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-[calc(100dvh-var(--header-h))] overflow-hidden">
      {/* Mobile secondary bar (< lg) */}
      <div className="lg:hidden flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[var(--text-primary)] bg-[var(--bg-subtle)] fs-ui font-medium cursor-pointer"
        >
          <List className="w-4 h-4" />
          目录大纲
        </button>

        <div
          role="tablist"
          aria-label="阅读或练习切换"
          className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 border border-[var(--border-subtle)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'read'}
            onClick={() => setMobileTab('read')}
            className={`px-3 py-1.5 rounded-md fs-ui font-medium cursor-pointer ${
              mobileTab === 'read'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            讲义精读
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'practice'}
            onClick={() => setMobileTab('practice')}
            className={`px-3 py-1.5 rounded-md fs-ui font-medium tabular-nums cursor-pointer ${
              mobileTab === 'practice'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            随堂练习 ({exerciseStats.total})
          </button>
        </div>
      </div>

      {/* Main 3-Pane Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {sidebarOpen && (
          <aside className="hidden lg:block w-[276px] shrink-0 border-r border-[var(--border-subtle)] h-full overflow-hidden">
            {sidebarContent}
          </aside>
        )}

        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div className="w-[84vw] max-w-[320px] h-full shadow-2xl border-r border-[var(--border-subtle)]">
              {sidebarContent}
            </div>
            <button
              type="button"
              aria-label="关闭目录"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex-1 bg-black/45"
            />
          </div>
        )}

        {/* Center Editorial Reading Desk */}
        <main
          ref={readerScrollRef}
          onScroll={(e) => {
            const scrolled = (e.currentTarget as HTMLDivElement).scrollTop > 10;
            if (scrolled !== lastScrolledRef.current) {
              lastScrolledRef.current = scrolled;
              const bar = toolbarRef.current;
              if (bar) {
                bar.classList.toggle('border-[var(--border-subtle)]', scrolled);
                bar.classList.toggle('border-transparent', !scrolled);
              }
            }
          }}
          className={`flex-1 min-w-0 h-full overflow-y-auto bg-[var(--bg-canvas)] ${
            mobileTab === 'practice' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Quiet Utility Bar — Zero backdrop-blur & zero React re-render on scroll */}
          <div
            ref={toolbarRef}
            className="sticky top-0 z-20 px-4 sm:px-8 py-2 flex items-center justify-between gap-3 bg-[var(--bg-canvas)] border-b border-transparent ui-transition"
          >
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleSidebar}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md fs-ui text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer ui-transition"
                title={sidebarOpen ? '收起目录侧栏' : '展开目录侧栏'}
              >
                {sidebarOpen ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
                <span>目录</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onToggleChapterDone(activeChapterId)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md fs-ui font-medium ui-transition tactile-press cursor-pointer ${
                  isDone
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {isDone ? '本讲已学完' : '标记学完'}
              </button>

              {!practiceOpen && (
                <button
                  type="button"
                  onClick={onTogglePractice}
                  className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white fs-ui font-medium ui-transition tactile-press cursor-pointer"
                >
                  <PanelRightOpen className="w-4 h-4" />
                  随堂练习 ({exerciseStats.total})
                </button>
              )}
            </div>
          </div>

          <div className="max-w-[740px] mx-auto px-5 sm:px-10 pt-4 pb-16">
            {loading ? (
              <div className="py-16 text-center fs-body text-[var(--text-muted)]">
                正在加载讲义内容...
              </div>
            ) : loadError ? (
              <div className="border-l-2 border-[var(--danger)] bg-[var(--danger-soft)] p-4 fs-body text-[var(--danger)]">
                加载讲义失败：{loadError}
              </div>
            ) : bundle ? (
              <>
                <MathMarkdown
                  ref={markdownRef}
                  markdown={bundle.markdown}
                  theme={theme}
                  scrollContainerRef={readerScrollRef}
                  onNavigateChapter={onSelectChapter}
                />

                {/* Quiet Metadata Footer + Downstream Unlock Preview */}
                <div className="mt-10 pt-5 border-t border-[var(--border-subtle)] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 fs-ui text-[var(--text-muted)] tabular-nums">
                    <span>
                      {bundle.group}
                      {bundle.isSupplement ? ' / 增补讲义' : ''}
                    </span>
                    <span>预计阅读 {bundle.readMinutes} 分钟</span>
                  </div>

                  {bundle.futureUnlocks.length > 0 && (
                    <div className="bg-[var(--bg-subtle)] rounded-md px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setUnlocksExpanded((v) => !v)}
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2 fs-ui font-semibold text-[var(--text-primary)]">
                          <Compass className="w-4 h-4 text-[var(--accent)]" />
                          本讲参与解锁的后续综合真题（{bundle.futureUnlocks.length} 题）
                        </span>
                        {unlocksExpanded ? (
                          <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                        )}
                      </button>

                      {unlocksExpanded && (
                        <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                          {bundle.futureUnlocks.map((u) => (
                            <button
                              key={`${u.id}-${u.target_section}`}
                              type="button"
                              onClick={() => onSelectChapter(u.target_section)}
                              className="flex items-center justify-between gap-2 py-1.5 text-left fs-ui hover:text-[var(--accent)] cursor-pointer"
                            >
                              <span className="truncate text-[var(--text-primary)]">
                                <span className="font-semibold tabular-nums mr-1.5">{u.id}</span>
                                {u.main_l_name}
                              </span>
                              <span className="shrink-0 text-[var(--accent)] font-medium tabular-nums">
                                {u.target_section}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Mobile Single Primary Action CTA after reading */}
                {exerciseStats.total > 0 && (
                  <div className="lg:hidden mt-8">
                    <button
                      type="button"
                      onClick={() => setMobileTab('practice')}
                      className="w-full py-3 rounded-lg bg-[var(--accent)] text-white font-medium fs-body flex items-center justify-center gap-2 tactile-press cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4" />
                      进入本讲随堂真题（{exerciseStats.total} 题）
                    </button>
                  </div>
                )}

                {/* Prev / Next Editorial Navigation */}
                <div className="mt-10 pt-6 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {prevInfo ? (
                    <button
                      type="button"
                      onClick={() => onSelectChapter(prevInfo.id)}
                      className="flex items-center gap-2.5 text-left text-[var(--text-secondary)] hover:text-[var(--accent)] ui-transition cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                      <div>
                        <div className="fs-ui text-[var(--text-muted)]">上一讲</div>
                        <div className="fs-body font-medium text-[var(--text-primary)]">
                          {prevInfo.title}
                        </div>
                      </div>
                    </button>
                  ) : (
                    <div />
                  )}

                  {nextInfo && (
                    <button
                      type="button"
                      onClick={() => onSelectChapter(nextInfo.id)}
                      className="flex items-center justify-end gap-2.5 text-right text-[var(--text-secondary)] hover:text-[var(--accent)] ui-transition cursor-pointer"
                    >
                      <div>
                        <div className="fs-ui text-[var(--text-muted)]">下一讲</div>
                        <div className="fs-body font-medium text-[var(--text-primary)]">
                          {nextInfo.title}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </main>

        {/* Desktop Drag Resize Hairline */}
        {practiceOpen && (
          <div
            onMouseDown={startResize}
            title="左右拖动调整随堂练习区宽度"
            className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-[var(--border-subtle)] hover:bg-[var(--accent)] ui-transition"
          />
        )}

        {/* Single Unified Practice Drawer */}
        <aside
          ref={practiceAsideRef}
          style={{ '--practice-w': `${practiceWidth}px` } as React.CSSProperties}
          className={`${mobileTab === 'practice' ? 'block w-full' : 'hidden'} ${
            practiceOpen ? 'lg:block lg:w-[var(--practice-w)]' : 'lg:hidden'
          } shrink-0 h-full overflow-hidden`}
        >
          {practicePanelContent}
        </aside>
      </div>
    </div>
  );
};
