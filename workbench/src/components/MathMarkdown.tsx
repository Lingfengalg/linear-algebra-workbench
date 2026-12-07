import React, { useEffect, useMemo, useRef } from 'react';
import { renderRichMarkdown } from '../lib/markdown';

interface MathMarkdownProps {
  markdown: string;
  compact?: boolean;
  theme?: 'light' | 'dark';
  onNavigateChapter?: (chapterId: string) => void;
  className?: string;
}

let mermaidSeq = 0;

export const MathMarkdown: React.FC<MathMarkdownProps> = ({
  markdown,
  compact = false,
  theme = 'light',
  onNavigateChapter,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderRichMarkdown(markdown, !compact), [markdown, compact]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const slots = Array.from(el.querySelectorAll<HTMLDivElement>('.mermaid-slot'));
    if (slots.length === 0) return;

    let cancelled = false;
    import('mermaid')
      .then(async (mod) => {
        if (cancelled) return;
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: theme === 'dark' ? 'dark' : 'default',
          securityLevel: 'loose',
          fontFamily: '"PingFang SC", "Microsoft YaHei UI", sans-serif',
        });
        for (const slot of slots) {
          const encoded = slot.getAttribute('data-mermaid');
          if (!encoded) continue;
          const def = decodeURIComponent(encoded);
          try {
            const id = `la-mermaid-${++mermaidSeq}`;
            const { svg } = await mermaid.render(id, def);
            if (!cancelled) {
              slot.innerHTML = svg;
            }
          } catch {
            if (!cancelled) {
              slot.innerHTML = `<pre><code>${def.replace(/</g, '&lt;')}</code></pre>`;
            }
          }
        }
      })
      .catch(() => {
        // Fallback already handles pre rendering if dynamic import fails
      });

    return () => {
      cancelled = true;
    };
  }, [html, theme]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('a');
    if (!target) return;
    const href = target.getAttribute('href') || '';
    if (href.startsWith('#/chapter/') && onNavigateChapter) {
      e.preventDefault();
      onNavigateChapter(href.slice('#/chapter/'.length));
    }
  };

  return (
    <div
      ref={containerRef}
      onClick={handleClick}
      className={`la-prose ${compact ? 'la-prose-compact' : ''} ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
