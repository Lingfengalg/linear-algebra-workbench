import katex from 'katex';
import { Marked } from 'marked';

const markedParser = new Marked({
  gfm: true,
  breaks: false,
});

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: true,
    });
  } catch {
    const escaped = tex.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return displayMode ? `<pre>${escaped}</pre>` : `<code>${escaped}</code>`;
  }
}

export function renderInlineMathHtml(text: string): string {
  if (!text.includes('$')) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  const parts: string[] = [];
  let work = text.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_, tex: string) => {
    const key = `@@INLINE_${parts.length}@@`;
    parts.push(renderKatexSafe(tex.trim(), false));
    return key;
  });
  work = work.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (let i = 0; i < parts.length; i++) {
    work = work.split(`@@INLINE_${i}@@`).join(parts[i]);
  }
  return work;
}

function classifyDivStyle(openTag: string): string {
  const s = openTag.toLowerCase();
  if (s.includes('#1565c0') || s.includes('#ebf3fb')) return 'ta-box ta-blue';
  if (s.includes('#0d7a5f') || s.includes('#e8f6f3')) return 'ta-box ta-green';
  if (s.includes('#c62828') || s.includes('#fdedec')) return 'ta-box ta-red';
  if (s.includes('#6a1b9a') || s.includes('#f4ecf7')) return 'ta-box ta-purple';
  return 'ta-box ta-frame';
}

export function makeHeadingSlug(text: string, idx: number): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[`*$\\{}]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]/g, '');
  return `sec-${idx}-${cleaned.slice(0, 32) || 'h'}`;
}

let scopeCounter = 0;

/**
 * Protects fenced code, Mermaid blocks, display math $$...$$, and inline math $...$,
 * expands textbook <div style="...">...</div> callouts with nested Markdown support,
 * runs marked.parse, restores KaTeX HTML in a single O(N) pass, and assigns heading IDs.
 */
export function renderRichMarkdown(rawMd: string, isRoot = true): string {
  if (!rawMd) return '';

  const scopeId = ++scopeCounter;
  const tokenMap = new Map<string, string>();
  let tokenIdx = 0;
  const pushToken = (html: string): string => {
    const key = `@@LA_${scopeId}_${tokenIdx++}_END@@`;
    tokenMap.set(key, html);
    return key;
  };

  let work = rawMd.replace(/\r\n/g, '\n');

  // 1. Protect fenced mermaid diagrams first
  work = work.replace(/```mermaid\s*\n([\s\S]*?)```/g, (_, body: string) => {
    const encoded = encodeURIComponent(body.trim());
    return `\n\n${pushToken(`<div class="mermaid-slot" data-mermaid="${encoded}"></div>`)}\n\n`;
  });

  // 2. Protect non-mermaid fenced code blocks before math tokenization
  work = work.replace(/```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)```/g, (_, lang: string, body: string) => {
    const esc = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cls = lang ? ` class="language-${lang}"` : '';
    return `\n\n${pushToken(`<pre><code${cls}>${esc}</code></pre>`)}\n\n`;
  });

  // 3. Protect standalone textbook <div style="..."> ... </div> callout blocks so inner Markdown + math render cleanly
  const lines = work.split('\n');
  const outLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('<div') && !trimmed.includes('</div>')) {
      const boxCls = classifyDivStyle(trimmed);
      const innerLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== '</div>') {
        innerLines.push(lines[j]);
        j++;
      }
      if (j < lines.length && lines[j].trim() === '</div>') {
        const innerHtml = renderRichMarkdown(innerLines.join('\n'), false);
        outLines.push('');
        outLines.push(pushToken(`<div class="${boxCls}">${innerHtml}</div>`));
        outLines.push('');
        i = j;
        continue;
      }
    }
    outLines.push(lines[i]);
  }
  work = outLines.join('\n');

  // 4. Protect display math $$...$$
  work = work.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => {
    const html = renderKatexSafe(tex.trim(), true);
    return `\n${pushToken(html)}\n`;
  });

  // 5. Protect inline math $...$ (avoid matching escaped \$ or line breaks)
  work = work.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (_, tex: string) => {
    const html = renderKatexSafe(tex.trim(), false);
    return pushToken(html);
  });

  // 6. Parse Markdown to HTML
  let rendered = markedParser.parse(work) as string;

  // 7. Restore all protected tokens in a single O(N) pass
  if (tokenMap.size > 0) {
    const re = new RegExp(`@@LA_${scopeId}_\\d+_END@@`, 'g');
    rendered = rendered.replace(re, (match) => tokenMap.get(match) ?? match);
  }

  // 8. On outermost document root pass only, assign deterministic sequential anchor IDs on <h2> and <h3>
  if (isRoot) {
    let idx = 0;
    rendered = rendered.replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (_, tag: string, inner: string) => {
      const id = `heading-sec-${idx++}`;
      return `<${tag} id="${id}">${inner}</${tag}>`;
    });
  }

  return rendered;
}
