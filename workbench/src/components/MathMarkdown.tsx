import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import {
  MarkdownChunk,
  renderRichMarkdown,
  splitMarkdownChunks,
} from '../lib/markdown';

export interface MathMarkdownHandle {
  scrollToHeading: (tocIdx: number) => void;
}

interface MathMarkdownProps {
  markdown: string;
  compact?: boolean;
  theme?: 'light' | 'dark';
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onNavigateChapter?: (chapterId: string) => void;
  className?: string;
}

let mermaidSeq = 0;
const mermaidSvgCache = new Map<string, string>();

const ChunkView: React.FC<{
  chunk: MarkdownChunk;
  mounted: boolean;
  lockedHeight?: number;
  assignHeadingIds: boolean;
  registerEl: (idx: number, el: HTMLDivElement | null) => void;
}> = React.memo(({ chunk, mounted, lockedHeight, assignHeadingIds, registerEl }) => {
  const html = useMemo(() => {
    if (!mounted) return '';
    return renderRichMarkdown(chunk.markdown, assignHeadingIds, chunk.headingStartIdx);
  }, [chunk.markdown, chunk.headingStartIdx, mounted, assignHeadingIds]);

  const setRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerEl(chunk.index, el);
    },
    [registerEl, chunk.index]
  );

  if (!mounted) {
    return (
      <div
        ref={setRef}
        data-chunk-idx={chunk.index}
        style={
          lockedHeight !== undefined
            ? { height: `${lockedHeight}px` }
            : { minHeight: `${chunk.estimatedHeight}px` }
        }
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      ref={setRef}
      data-chunk-idx={chunk.index}
      className="md-chunk"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

const MathMarkdownInner = forwardRef<MathMarkdownHandle, MathMarkdownProps>(
  (
    {
      markdown,
      compact = false,
      theme = 'light',
      scrollContainerRef,
      onNavigateChapter,
      className = '',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const chunkElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
    const measuredHeightsRef = useRef<Map<number, number>>(new Map());

    const chunks = useMemo(() => {
      if (compact) return [];
      return splitMarkdownChunks(markdown);
    }, [markdown, compact]);

    const compactHtml = useMemo(() => {
      if (!compact) return '';
      return renderRichMarkdown(markdown, false, 0);
    }, [markdown, compact]);

    const [mountedChunks, setMountedChunks] = useState<Record<number, true>>(() => ({
      0: true,
      1: true,
      2: true,
    }));

    // Reset visible chunk window cleanly whenever markdown source changes
    useEffect(() => {
      if (compact) return;
      measuredHeightsRef.current.clear();
      const init: Record<number, true> = {};
      for (let i = 0; i < Math.min(3, chunks.length); i++) {
        init[i] = true;
      }
      setMountedChunks(init);
    }, [markdown, compact, chunks.length]);

    // Mount chunks cleanly before they enter the scroll viewport
    useEffect(() => {
      if (compact || chunks.length <= 1) return;
      const rootEl = scrollContainerRef?.current ?? null;
      const observer = new IntersectionObserver(
        (entries) => {
          const toAdd: number[] = [];
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const raw = entry.target.getAttribute('data-chunk-idx');
            if (raw === null) continue;
            const idx = Number(raw);
            toAdd.push(idx);
            if (idx + 1 < chunks.length) toAdd.push(idx + 1);
          }
          if (toAdd.length === 0) return;
          setMountedChunks((prev) => {
            let changed = false;
            const next = { ...prev };
            for (const idx of toAdd) {
              if (!next[idx]) {
                next[idx] = true;
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        },
        {
          root: rootEl,
          rootMargin: '1400px 0px',
          threshold: 0,
        }
      );

      for (const el of chunkElsRef.current.values()) {
        observer.observe(el);
      }

      return () => observer.disconnect();
    }, [compact, chunks, scrollContainerRef, markdown]);

    // Reclaim far-offscreen chunk DOM nodes after scroll settles (exact height lock prevents jumps)
    useEffect(() => {
      if (compact || chunks.length <= 6) return;
      const scroller = scrollContainerRef?.current;
      if (!scroller) return;

      let idleTimer: number | null = null;
      const pruneFarChunks = () => {
        const viewRect = scroller.getBoundingClientRect();
        const topCutoff = viewRect.top - 3200;
        const bottomCutoff = viewRect.bottom + 3200;
        const activeEl = document.activeElement;

        setMountedChunks((prev) => {
          const keys = Object.keys(prev);
          if (keys.length <= 8) return prev;
          const next = { ...prev };
          let changed = false;
          for (const k of keys) {
            const idx = Number(k);
            const el = chunkElsRef.current.get(idx);
            if (!el) continue;
            if (activeEl && el.contains(activeEl)) continue;
            const r = el.getBoundingClientRect();
            if (r.bottom < topCutoff || r.top > bottomCutoff) {
              measuredHeightsRef.current.set(idx, el.offsetHeight);
              delete next[idx];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      };

      const onScroll = () => {
        if (idleTimer !== null) window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(pruneFarChunks, 240);
      };

      scroller.addEventListener('scroll', onScroll, { passive: true });
      return () => {
        scroller.removeEventListener('scroll', onScroll);
        if (idleTimer !== null) window.clearTimeout(idleTimer);
      };
    }, [compact, chunks.length, scrollContainerRef, markdown]);

    useImperativeHandle(
      ref,
      () => ({
        scrollToHeading(tocIdx: number) {
          if (compact) {
            const el = document.getElementById(`heading-sec-${tocIdx}`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
          }
          let targetChunk = chunks.find(
            (c) => tocIdx >= c.headingStartIdx && tocIdx < c.headingStartIdx + c.headingCount
          );
          if (!targetChunk && chunks.length > 0) {
            targetChunk = chunks[chunks.length - 1];
          }
          if (targetChunk) {
            const idx = targetChunk.index;
            flushSync(() => {
              setMountedChunks((prev) => {
                const next = { ...prev };
                next[idx] = true;
                if (idx > 0) next[idx - 1] = true;
                if (idx + 1 < chunks.length) next[idx + 1] = true;
                return next;
              });
            });
          }
          const scrollTarget = (el: HTMLElement | null) => {
            if (!el) return;
            const scroller = scrollContainerRef?.current;
            let behavior: ScrollBehavior = 'smooth';
            if (scroller) {
              const dist = Math.abs(el.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
              if (dist > 1800) behavior = 'auto';
            }
            el.scrollIntoView({ behavior, block: 'start' });
          };
          window.requestAnimationFrame(() => {
            const el = document.getElementById(`heading-sec-${tocIdx}`);
            if (el) {
              scrollTarget(el);
            } else if (targetChunk) {
              scrollTarget(chunkElsRef.current.get(targetChunk.index) ?? null);
            }
          });
        },
      }),
      [compact, chunks]
    );

    // Lazy Mermaid hydration: only import and execute Mermaid when a diagram approaches viewport
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const isUnmountedRef = useRef(false);
    useEffect(() => {
      isUnmountedRef.current = false;
      return () => {
        isUnmountedRef.current = true;
      };
    }, []);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const slots = Array.from(container.querySelectorAll<HTMLDivElement>('.mermaid-slot'));
      if (slots.length === 0) return;

      const renderSlot = async (slot: HTMLDivElement) => {
        const activeTheme = themeRef.current;
        if (slot.getAttribute('data-mermaid-theme') === activeTheme) return;
        const encoded = slot.getAttribute('data-mermaid');
        if (!encoded) return;
        const def = decodeURIComponent(encoded);
        const cacheKey = `${activeTheme}:${def}`;
        const cachedSvg = mermaidSvgCache.get(cacheKey);
        if (cachedSvg) {
          slot.innerHTML = cachedSvg;
          slot.setAttribute('data-mermaid-theme', activeTheme);
          return;
        }
        try {
          const mod = await import('mermaid');
          if (isUnmountedRef.current || themeRef.current !== activeTheme) return;
          const mermaid = mod.default;
          mermaid.initialize({
            startOnLoad: false,
            theme: activeTheme === 'dark' ? 'dark' : 'default',
            securityLevel: 'loose',
            fontFamily: '"PingFang SC", "Microsoft YaHei UI", sans-serif',
          });
          const id = `la-mermaid-${++mermaidSeq}`;
          const { svg } = await mermaid.render(id, def);
          mermaidSvgCache.set(cacheKey, svg);
          if (!isUnmountedRef.current && themeRef.current === activeTheme && slot.isConnected) {
            slot.innerHTML = svg;
            slot.setAttribute('data-mermaid-theme', activeTheme);
          }
        } catch {
          if (!isUnmountedRef.current && slot.isConnected) {
            slot.innerHTML = `<pre><code>${def.replace(/</g, '&lt;')}</code></pre>`;
          }
        }
      };

      const rootEl = compact ? null : scrollContainerRef?.current ?? null;
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const slot = entry.target as HTMLDivElement;
            observer.unobserve(slot);
            void renderSlot(slot);
          }
        },
        { root: rootEl, rootMargin: '900px 0px', threshold: 0 }
      );

      for (const slot of slots) {
        if (slot.getAttribute('data-mermaid-theme') !== theme) {
          observer.observe(slot);
        }
      }

      return () => {
        observer.disconnect();
      };
    }, [compact, theme, mountedChunks, compactHtml, scrollContainerRef]);

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const target = (e.target as HTMLElement).closest('a');
      if (!target) return;
      const href = target.getAttribute('href') || '';
      if (href.startsWith('#/chapter/') && onNavigateChapter) {
        e.preventDefault();
        onNavigateChapter(href.slice('#/chapter/'.length));
      }
    };

    const registerEl = useCallback((idx: number, el: HTMLDivElement | null) => {
      if (el) {
        chunkElsRef.current.set(idx, el);
      } else {
        chunkElsRef.current.delete(idx);
      }
    }, []);

    if (compact) {
      return (
        <div
          ref={containerRef}
          onClick={handleClick}
          className={`la-prose la-prose-compact ${className}`}
          dangerouslySetInnerHTML={{ __html: compactHtml }}
        />
      );
    }

    return (
      <div
        ref={containerRef}
        onClick={handleClick}
        className={`la-prose ${className}`}
      >
        {chunks.map((chunk) => (
          <ChunkView
            key={chunk.index}
            chunk={chunk}
            mounted={Boolean(mountedChunks[chunk.index])}
            lockedHeight={measuredHeightsRef.current.get(chunk.index)}
            assignHeadingIds
            registerEl={registerEl}
          />
        ))}
      </div>
    );
  }
);

MathMarkdownInner.displayName = 'MathMarkdown';

export const MathMarkdown = React.memo(MathMarkdownInner);
