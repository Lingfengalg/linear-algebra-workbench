import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import {
  AttemptRecord,
  AttemptStatus,
  createEmptyAttempt,
  ExerciseItem,
  MISTAKE_REASONS,
} from '../types';
import { MathMarkdown } from './MathMarkdown';

type RevealTab = 'none' | 'hint' | 'quick' | 'solution' | 'draft';

interface ExerciseCardProps {
  exercise: ExerciseItem;
  attempt?: AttemptRecord;
  sectionTitles: Record<string, string>;
  theme: 'light' | 'dark';
  indexLabel?: string;
  compactHeader?: boolean;
  collapseReflection?: boolean;
  onUpdateAttempt: (exerciseId: string, updater: (prev: AttemptRecord) => AttemptRecord) => void;
  onJumpSection: (sectionId: string) => void;
  showSectionLink?: boolean;
}

const ExerciseCardInner: React.FC<ExerciseCardProps> = ({
  exercise,
  attempt,
  sectionTitles,
  theme,
  indexLabel,
  compactHeader = false,
  collapseReflection = false,
  onUpdateAttempt,
  onJumpSection,
  showSectionLink = false,
}) => {
  const rec = attempt ?? createEmptyAttempt();
  const [reveal, setReveal] = useState<RevealTab>('none');
  const [showReflection, setShowReflection] = useState<boolean>(
    !collapseReflection && (rec.inWrongBook || rec.status === 'wrong' || rec.status === 'uncertain')
  );
  const [localDraft, setLocalDraft] = useState<string>(rec.draft);
  const [localNote, setLocalNote] = useState<string>(rec.note);
  const draftTimerRef = useRef<number | null>(null);
  const noteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLocalDraft(rec.draft);
  }, [exercise.id, rec.draft]);

  useEffect(() => {
    setLocalNote(rec.note);
  }, [exercise.id, rec.note]);

  useEffect(() => {
    return () => {
      if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
      if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
    };
  }, []);

  const now = () => Date.now();

  const setStatus = (nextStatus: AttemptStatus) => {
    const ts = now();
    onUpdateAttempt(exercise.id, (prev) => {
      const base: AttemptRecord = { ...prev, status: nextStatus, updatedAt: ts };
      if (nextStatus === 'wrong' || nextStatus === 'uncertain') {
        setShowReflection(true);
        return {
          ...base,
          inWrongBook: true,
          masteredAfterWrong: false,
          wrongAddedAt: prev.wrongAddedAt ?? ts,
        };
      }
      if (nextStatus === 'correct' && prev.inWrongBook) {
        return {
          ...base,
          masteredAfterWrong: true,
          reviewCount: prev.reviewCount + 1,
          lastReviewedAt: ts,
        };
      }
      return base;
    });
  };

  const toggleWrongBook = () => {
    const ts = now();
    onUpdateAttempt(exercise.id, (prev) => {
      const nextIn = !prev.inWrongBook;
      if (nextIn) setShowReflection(true);
      return {
        ...prev,
        inWrongBook: nextIn,
        masteredAfterWrong: nextIn ? false : prev.masteredAfterWrong,
        wrongAddedAt: nextIn ? prev.wrongAddedAt ?? ts : prev.wrongAddedAt,
        updatedAt: ts,
      };
    });
  };

  const toggleReveal = (tab: RevealTab) => {
    setReveal((cur) => (cur === tab ? 'none' : tab));
  };

  const isActiveWrong = rec.inWrongBook && !rec.masteredAfterWrong;
  const accentStripClass = isActiveWrong
    ? rec.status === 'uncertain'
      ? 'border-l-[3px] border-l-[var(--warn)] pl-3.5'
      : 'border-l-[3px] border-l-[var(--danger)] pl-3.5'
    : rec.status === 'correct'
    ? 'border-l-[3px] border-l-[var(--success)] pl-3.5'
    : '';

  const statusText = isActiveWrong
    ? rec.status === 'uncertain'
      ? '存疑待巩固'
      : '错题待攻克'
    : rec.inWrongBook && rec.masteredAfterWrong
    ? '错题已攻克'
    : rec.status === 'correct'
    ? '已掌握'
    : '';

  const statusColorClass =
    rec.status === 'correct' || rec.masteredAfterWrong
      ? 'text-[var(--success)]'
      : rec.status === 'uncertain'
      ? 'text-[var(--warn)]'
      : 'text-[var(--danger)]';

  return (
    <article className={`ex-card-item py-5 border-b border-[var(--border-subtle)] last:border-b-0 ${accentStripClass}`}>
      {/* Clean Typographic Metadata Header (Zero Badges, Zero Monospace) */}
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          {indexLabel && (
            <span className="fs-ui text-[var(--text-muted)] tabular-nums">{indexLabel}</span>
          )}
          <span className="fs-body font-bold text-[var(--text-primary)] tabular-nums">
            {exercise.id}
          </span>
          <span className="fs-ui font-semibold text-[var(--text-primary)]">
            {exercise.main_l_name || exercise.topic_name}
          </span>
          {exercise.is_synthesis && (
            <span
              className="fs-ui font-medium text-[var(--synth)]"
              title="前置知识点已学完，本题跨多章融合考查"
            >
              跨章综合
            </span>
          )}
          {showSectionLink && (
            <button
              type="button"
              onClick={() => onJumpSection(exercise.target_section)}
              className="inline-flex items-center gap-0.5 fs-ui font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline cursor-pointer"
            >
              <span>{sectionTitles[exercise.target_section] || exercise.target_section}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 fs-ui text-[var(--text-muted)] tabular-nums">
          {statusText && <span className={`font-semibold ${statusColorClass}`}>{statusText}</span>}
          {!compactHeader && (
            <span title={exercise.paper || exercise.origin_ref}>
              {exercise.year ? `${exercise.year} 真题` : `习题P${exercise.page_ex}`}
            </span>
          )}
        </div>
      </header>

      {/* Pre-determinant Method Guidance */}
      {exercise.method_note && (
        <div className="mt-3 border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 fs-ui text-[var(--text-secondary)]">
          {exercise.method_note}
        </div>
      )}

      {/* Problem Stem */}
      <div className="mt-3">
        <MathMarkdown markdown={exercise.stem_md} compact theme={theme} />
      </div>

      {/* Prerequisite Jumps (Clean Typographic Row) */}
      {exercise.prereq_sections.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 fs-ui text-[var(--text-muted)]">
          <span>先修节点</span>
          {exercise.prereq_sections.map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => onJumpSection(sid)}
              className="text-[var(--accent)] hover:underline cursor-pointer font-medium tabular-nums"
            >
              {sectionTitles[sid] ? `${sid} ${sectionTitles[sid].replace(/^\S+\s+/, '')}` : sid}
            </button>
          ))}
        </div>
      )}

      {/* Underline Tab Strip + Segmented Assessment Row (Zero Button Walls) */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]/70">
        {/* Underline Study Reveal Tabs */}
        <div role="tablist" aria-label="解题辅助" className="flex items-center gap-4">
          {(
            [
              ['hint', '考点提示'],
              ['quick', '速查答案'],
              ['solution', '完整详解'],
              ['draft', rec.draft ? '草稿*' : '草稿本'],
            ] as [RevealTab, string][]
          ).map(([tabKey, label]) => {
            const active = reveal === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => toggleReveal(tabKey)}
                className={`py-1.5 fs-ui font-medium border-b-2 ui-transition cursor-pointer ${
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

        {/* Connected Segmented Assessment + Bookmark */}
        <div className="flex items-center gap-2.5">
          <div
            role="radiogroup"
            aria-label="做题掌握情况"
            className="inline-flex items-center rounded-lg bg-[var(--bg-subtle)] p-0.5 border border-[var(--border-subtle)]"
          >
            {(
              [
                ['correct', rec.inWrongBook ? '重刷做对' : '做对了', 'bg-[var(--success)] text-white'],
                ['uncertain', '存疑', 'bg-[var(--warn)] text-white'],
                ['wrong', '记入错题', 'bg-[var(--danger)] text-white'],
              ] as [AttemptStatus, string, string][]
            ).map(([statusKey, label, activeCls]) => {
              const selected = rec.status === statusKey;
              return (
                <button
                  key={statusKey}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setStatus(statusKey)}
                  className={`px-2.5 py-1 rounded-md fs-ui font-medium ui-transition tactile-press cursor-pointer ${
                    selected
                      ? activeCls
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              if (rec.inWrongBook) {
                setShowReflection((v) => !v);
              } else {
                toggleWrongBook();
              }
            }}
            title={rec.inWrongBook ? (showReflection ? '收起复盘笔记' : '展开错因与复盘') : '加入错题本'}
            className={`p-1.5 rounded-md ui-transition cursor-pointer ${
              rec.inWrongBook
                ? 'text-[var(--danger)] bg-[var(--danger-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Bookmark className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expandable Tonal Study Panel (No Outer Bordered Card Cage) */}
      {reveal === 'draft' && (
        <div className="mt-3 bg-[var(--bg-subtle)] rounded-md p-3.5">
          <label
            htmlFor={`draft-${exercise.id}`}
            className="block fs-ui font-semibold text-[var(--text-primary)] mb-1.5"
          >
            个人演算草稿（自动保存）
          </label>
          <textarea
            id={`draft-${exercise.id}`}
            value={localDraft}
            onChange={(e) => {
              const val = e.target.value;
              setLocalDraft(val);
              if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
              draftTimerRef.current = window.setTimeout(() => {
                onUpdateAttempt(exercise.id, (prev) => ({
                  ...prev,
                  draft: val,
                  updatedAt: now(),
                }));
              }, 220);
            }}
            onBlur={() => {
              if (draftTimerRef.current !== null) {
                window.clearTimeout(draftTimerRef.current);
                draftTimerRef.current = null;
              }
              if (localDraft !== rec.draft) {
                onUpdateAttempt(exercise.id, (prev) => ({
                  ...prev,
                  draft: localDraft,
                  updatedAt: now(),
                }));
              }
            }}
            rows={3}
            placeholder="记下关键矩阵变换、思路卡壳点或中间答案..."
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 fs-ui text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      )}

      {reveal === 'hint' && (
        <div className="mt-3 bg-[var(--bg-subtle)] rounded-md px-4 py-3 fs-ui text-[var(--text-secondary)]">
          <div className="font-semibold text-[var(--text-primary)] mb-1">考察点与解法提示</div>
          {exercise.ex_tags && <p className="my-1">{exercise.ex_tags}</p>}
          {exercise.sol_tags && <p className="my-1">{exercise.sol_tags}</p>}
          {exercise.paper && (
            <p className="mt-1.5 mb-0 text-[var(--text-muted)]">
              来源：{exercise.paper}（{exercise.origin_ref}）
            </p>
          )}
        </div>
      )}

      {reveal === 'quick' && (
        <div className="mt-3 bg-[var(--ta-blue-bg)] rounded-md px-4 py-3">
          <div className="fs-ui font-semibold text-[var(--ta-blue-border)] mb-1">速查参考答案</div>
          <MathMarkdown
            markdown={exercise.quick_answer_md || '暂无独立速查答案，请看完整详解。'}
            compact
            theme={theme}
          />
        </div>
      )}

      {reveal === 'solution' && (
        <div className="mt-3 bg-[var(--bg-subtle)] rounded-md px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--border-subtle)] fs-ui text-[var(--text-muted)]">
            <span className="font-semibold text-[var(--text-primary)]">官方解析与详证</span>
            <span className="tabular-nums">
              题库P{exercise.page_ex} / 详解P{exercise.page_sol}
            </span>
          </div>
          <MathMarkdown markdown={exercise.solution_md} compact theme={theme} />
        </div>
      )}

      {/* Clean Wrong-Book Reflection Editor (<select> instead of 6-button wall) */}
      {showReflection && rec.inWrongBook && (
        <div className="mt-3 bg-[var(--bg-subtle)] rounded-md p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <label
                htmlFor={`reason-${exercise.id}`}
                className="fs-ui font-semibold text-[var(--text-primary)]"
              >
                错因归类
              </label>
              <select
                id={`reason-${exercise.id}`}
                value={rec.errorReason}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateAttempt(exercise.id, (prev) => ({
                    ...prev,
                    errorReason: val,
                    updatedAt: now(),
                  }));
                }}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 fs-ui text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="">暂未归因</option>
                {MISTAKE_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
              {rec.reviewCount > 0 && (
                <span className="fs-ui text-[var(--text-muted)] tabular-nums">
                  已重刷 {rec.reviewCount} 次
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {rec.masteredAfterWrong && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAttempt(exercise.id, (prev) => ({
                      ...prev,
                      masteredAfterWrong: false,
                      status: 'wrong',
                      updatedAt: now(),
                    }))
                  }
                  className="fs-ui text-[var(--warn)] hover:underline cursor-pointer"
                >
                  重标为待巩固
                </button>
              )}
              <button
                type="button"
                onClick={toggleWrongBook}
                title="移出错题本"
                className="inline-flex items-center gap-1 fs-ui text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                移出
              </button>
            </div>
          </div>

          <textarea
            value={localNote}
            onChange={(e) => {
              const val = e.target.value;
              setLocalNote(val);
              if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
              noteTimerRef.current = window.setTimeout(() => {
                onUpdateAttempt(exercise.id, (prev) => ({
                  ...prev,
                  note: val,
                  updatedAt: now(),
                }));
              }, 220);
            }}
            onBlur={() => {
              if (noteTimerRef.current !== null) {
                window.clearTimeout(noteTimerRef.current);
                noteTimerRef.current = null;
              }
              if (localNote !== rec.note) {
                onUpdateAttempt(exercise.id, (prev) => ({
                  ...prev,
                  note: localNote,
                  updatedAt: now(),
                }));
              }
            }}
            rows={2}
            placeholder="写下避坑提醒（例如：求旋转曲面先固定转轴变量，再代换剩余变量平方和）..."
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 fs-ui text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      )}
    </article>
  );
};

export const ExerciseCard = React.memo(ExerciseCardInner);
