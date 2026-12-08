import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileText, Search, X } from 'lucide-react';
import { CurriculumItem, ExerciseItem } from '../types';

interface SearchModalProps {
  open: boolean;
  curriculum: CurriculumItem[];
  exercises: ExerciseItem[];
  onClose: () => void;
  onSelectChapter: (sectionId: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  curriculum,
  exercises,
  onClose,
  onSelectChapter,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const indexedExercises = useMemo(
    () =>
      exercises.map((e) => ({
        ex: e,
        hay: `${e.id} ${e.main_l_name} ${e.ex_tags} ${e.stem_md} ${e.paper}`.toLowerCase(),
      })),
    [exercises]
  );

  const { chapHits, exHits } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        chapHits: curriculum.slice(0, 8),
        exHits: [] as ExerciseItem[],
      };
    }
    const chaps = curriculum.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.topicNames.some((t) => t.toLowerCase().includes(q))
    );
    const exs = indexedExercises
      .filter((item) => item.hay.includes(q))
      .slice(0, 18)
      .map((item) => item.ex);
    return { chapHits: chaps, exHits: exs };
  }, [query, curriculum, indexedExercises]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜讲义章节、考点（如 施密特 / 旋转曲面 / 二次型）或题号（如 5.2.15）..."
            className="flex-1 bg-transparent fs-body text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭检索"
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60dvh] overflow-y-auto p-3 space-y-4">
          {chapHits.length > 0 && (
            <div>
              <div className="px-2 pb-1 fs-ui font-semibold text-[var(--text-muted)]">
                讲义章节
              </div>
              <div className="divide-y divide-[var(--border-subtle)]/70">
                {chapHits.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectChapter(c.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[var(--bg-subtle)] text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 fs-ui font-medium text-[var(--text-primary)]">
                      <BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      {c.title}
                    </span>
                    <span className="fs-ui text-[var(--text-muted)] tabular-nums">
                      {c.totalCount} 题
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {exHits.length > 0 && (
            <div>
              <div className="px-2 pb-1 fs-ui font-semibold text-[var(--text-muted)]">
                匹配真题（点击跳转所属讲义与练习）
              </div>
              <div className="divide-y divide-[var(--border-subtle)]/70">
                {exHits.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      onSelectChapter(ex.target_section);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[var(--bg-subtle)] text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0 fs-ui text-[var(--text-primary)]">
                      <FileText className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      <span className="font-semibold tabular-nums shrink-0">{ex.id}</span>
                      <span className="truncate">{ex.main_l_name}</span>
                    </span>
                    <span className="shrink-0 fs-ui text-[var(--accent)] font-medium tabular-nums">
                      章节 {ex.target_section}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {chapHits.length === 0 && exHits.length === 0 && (
            <div className="py-10 text-center fs-ui text-[var(--text-muted)]">
              未找到匹配的章节或真题。
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
