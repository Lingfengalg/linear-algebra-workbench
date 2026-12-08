import katex from 'katex';
import { Marked } from 'marked';

const markedParser = new Marked({
  gfm: true,
  breaks: false,
});

const MAX_RENDER_CACHE = 160;
const renderCache = new Map<string, string>();
const inlineMathCache = new Map<string, string>();

function setBoundedCache(map: Map<string, string>, key: string, value: string, limit: number): void {
  if (map.size >= limit) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
  map.set(key, value);
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      output: 'html',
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
  const cached = inlineMathCache.get(text);
  if (cached !== undefined) return cached;

  let result: string;
  if (!text.includes('$')) {
    result = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  } else {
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
    result = work;
  }

  setBoundedCache(inlineMathCache, text, result, 300);
  return result;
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

export interface MarkdownChunk {
  index: number;
  markdown: string;
  headingStartIdx: number;
  headingCount: number;
  estimatedHeight: number;
}

/**
 * Splits a long Markdown chapter at safe top-level semantic boundaries
 * (never breaking fenced code, <div>...</div> callouts, $$...$$ math blocks,
 * blockquotes, tables, lists, or trailing footnote definitions) so the
 * reader can mount and recycle chunks in a viewport window with exact TOC IDs.
 */
export function splitMarkdownChunks(rawMd: string, targetChars = 4600): MarkdownChunk[] {
  if (!rawMd) return [];
  const normalized = rawMd.replace(/\r\n/g, '\n');
  if (normalized.length <= 6500) {
    let hCount = 0;
    let inCode = false;
    for (const l of normalized.split('\n')) {
      const t = l.trim();
      if (t.startsWith('```')) {
        inCode = !inCode;
        continue;
      }
      if (!inCode && /^#{2,3}\s+/.test(t)) hCount++;
    }
    return [
      {
        index: 0,
        markdown: normalized,
        headingStartIdx: 0,
        headingCount: hCount,
        estimatedHeight: Math.max(180, Math.round(normalized.length * 0.44)),
      },
    ];
  }

  const lines = normalized.split('\n');
  const chunks: MarkdownChunk[] = [];

  let buf: string[] = [];
  let bufChars = 0;
  let chunkStartHeading = 0;
  let chunkHeadings = 0;
  let totalHeadings = 0;

  let inFence = false;
  let divDepth = 0;
  let inDisplayMath = false;

  const flush = () => {
    if (buf.length === 0) return;
    const text = buf.join('\n').trim();
    if (text) {
      chunks.push({
        index: chunks.length,
        markdown: text,
        headingStartIdx: chunkStartHeading,
        headingCount: chunkHeadings,
        estimatedHeight: Math.max(120, Math.round(text.length * 0.44)),
      });
      chunkStartHeading = totalHeadings;
      chunkHeadings = 0;
    }
    buf = [];
    bufChars = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isTopLevelSafe = !inFence && divDepth === 0 && !inDisplayMath;

    // Split BEFORE top-level headings / horizontal rules once buffer has meaningful content
    if (isTopLevelSafe && bufChars >= 2200) {
      const isH2 = /^##\s+/.test(trimmed);
      const isH3 = /^###\s+/.test(trimmed);
      const isHr = trimmed === '---';
      if (isH2 || ((isH3 || isHr) && bufChars >= targetChars * 0.8)) {
        flush();
      }
    }

    buf.push(line);
    bufChars += line.length + 1;

    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (trimmed.startsWith('<div') && !trimmed.includes('</div>')) {
      divDepth++;
    } else if (trimmed === '</div>' && divDepth > 0) {
      divDepth--;
    }

    // Track display math blocks cleanly ($$...$$ single-line vs multiline $$)
    let dd = 0;
    let pos = 0;
    while ((pos = line.indexOf('$$', pos)) !== -1) {
      dd++;
      pos += 2;
    }
    if (dd % 2 === 1) {
      inDisplayMath = !inDisplayMath;
    }

    if (/^#{2,3}\s+/.test(trimmed)) {
      totalHeadings++;
      chunkHeadings++;
    }

    // Fallback safe split at blank lines inside very long unbroken prose sections
    if (
      bufChars >= targetChars * 1.25 &&
      !inFence &&
      divDepth === 0 &&
      !inDisplayMath &&
      trimmed === ''
    ) {
      // Peek next non-blank line to avoid splitting inside blockquotes, tables, lists, or footnotes
      let nextIdx = i + 1;
      while (nextIdx < lines.length && lines[nextIdx].trim() === '') nextIdx++;
      if (nextIdx < lines.length) {
        const nextLine = lines[nextIdx];
        const nextTrim = nextLine.trim();
        const prevTrim = i > 0 ? lines[i - 1].trim() : '';
        const touchesFootnoteDef = /^\[\^[^\]]+\]:/.test(nextTrim);
        const insideQuoteOrTable =
          prevTrim.startsWith('>') ||
          nextTrim.startsWith('>') ||
          prevTrim.startsWith('|') ||
          nextTrim.startsWith('|');
        const nextIsIndentedOrList =
          /^\s+/.test(nextLine) || /^([-*+]|\d+\.)\s+/.test(nextTrim);
        if (!touchesFootnoteDef && !insideQuoteOrTable && !nextIsIndentedOrList) {
          flush();
        }
      }
    }
  }

  flush();
  return chunks;
}

let scopeCounter = 0;

/**
 * Parses Markdown + math into HTML, assigns sequential #heading-sec-N anchors when
 * assignHeadingIds=true (starting at headingStartIdx), and caches intermediate HTML.
 */
export function renderRichMarkdown(
  rawMd: string,
  assignHeadingIds = true,
  headingStartIdx = 0
): string {
  if (!rawMd) return '';

  const cacheKey = `${assignHeadingIds ? '1' : '0'}:${rawMd}`;
  let baseHtml = renderCache.get(cacheKey);

  if (baseHtml === undefined) {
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

    // 3. Protect standalone textbook <div style="..."> ... </div> callout blocks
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

    // 5. Protect inline math $...$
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

    // 8. Optimize async image decoding without suppressing immediate viewport decode
    rendered = rendered.replace(/<img\s+/g, '<img decoding="async" ');

    baseHtml = rendered;
    setBoundedCache(renderCache, cacheKey, baseHtml, MAX_RENDER_CACHE);
  }

  if (!assignHeadingIds) {
    return baseHtml;
  }

  let idx = headingStartIdx;
  return baseHtml.replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (_, tag: string, inner: string) => {
    const id = `heading-sec-${idx++}`;
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
}
