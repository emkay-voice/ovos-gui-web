/**
 * Markdown, a safe part of it (issue #2), for a skill that wants a heading, a short list and maybe a picture without
 * a template of its own: `SYSTEM_text` with `"format": "markdown"`, or `{"type": "markdown", "text": "…"}` on a page.
 *
 * Headings, paragraphs, **bold**, *italic*, `code`, code blocks, lists (also numbered, also nested), quotes, a line
 * across, tables, links and pictures. The text is never parsed as HTML: everything is built as elements and text
 * nodes, so `<b>` or `<script>` in it is shown as the letters it is. Links go to http(s) and mailto only and open
 * outside the screen; pictures follow the GUI-1 rule (http(s) or `data:image/`). Anything else stays plain text.
 */
import { h, imageSrc, type TemplateContext } from './templates';

type Kid = Node | string;

const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

/** The inline marks of one line or paragraph: code, pictures, links, bold, italic, line breaks. */
export function inline(src: string, ctx: TemplateContext): Kid[] {
  const out: Kid[] = [];
  let plain = '';
  const flush = () => {
    if (plain) out.push(plain);
    plain = '';
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const rest = src.slice(i);
    let m: RegExpExecArray | null;
    if (c === '\\' && i + 1 < src.length && /[\\`*_[\]()#!|>~-]/.test(src[i + 1])) {
      plain += src[i + 1];
      i += 2;
      continue;
    }
    if (c === '`' && (m = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(rest))) {
      flush();
      out.push(h('code', {}, m[2].trim() || m[2]));
      i += m[0].length;
      continue;
    }
    if (c === '!' && (m = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/.exec(rest))) {
      flush();
      const src2 = imageSrc(m[2], ctx, 'a picture in the markdown');
      out.push(src2 ? h('img', { src: src2, alt: m[1] }) : m[1]);
      i += m[0].length;
      continue;
    }
    if (c === '[' && (m = /^\[((?:[^\]\\]|\\.)*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/.exec(rest))) {
      flush();
      const kids = inline(m[1], ctx);
      out.push(SAFE_LINK.test(m[2]) ? h('a', { href: m[2], target: '_blank', rel: 'noopener noreferrer' }, ...kids) : h('span', {}, ...kids));
      i += m[0].length;
      continue;
    }
    if ((c === '*' || c === '_') && (m = (c === '*' ? /^\*\*(?=\S)([\s\S]*?\S)\*\*/ : /^__(?=\S)([\s\S]*?\S)__(?!\w)/).exec(rest))) {
      flush();
      out.push(h('strong', {}, ...inline(m[1], ctx)));
      i += m[0].length;
      continue;
    }
    if ((c === '*' || c === '_') && (c === '*' || !/\w/.test(src[i - 1] ?? '')) && (m = (c === '*' ? /^\*(?=\S)([\s\S]*?\S)\*/ : /^_(?=\S)([\s\S]*?\S)_(?!\w)/).exec(rest))) {
      flush();
      out.push(h('em', {}, ...inline(m[1], ctx)));
      i += m[0].length;
      continue;
    }
    if (c === '~' && (m = /^~~(?=\S)([\s\S]*?\S)~~/.exec(rest))) {
      flush();
      out.push(h('del', {}, ...inline(m[1], ctx)));
      i += m[0].length;
      continue;
    }
    if (c === '\n') {
      // two spaces or a backslash at the end of a line is a line break; otherwise a space
      if (/ {2,}$/.test(plain) || plain.endsWith('\\')) {
        plain = plain.replace(/(\s{2,}|\\)$/, '');
        flush();
        out.push(h('br'));
      } else plain += ' ';
      i++;
      continue;
    }
    plain += c;
    i++;
  }
  flush();
  return out;
}

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s{0,3}(```+|~~~+)\s*([\w+-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cells = (line: string) => {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
};

/** A list from `lines` (all items and their continuation lines), nested by indent. */
function listOf(lines: string[], ctx: TemplateContext): HTMLElement {
  const first = ITEM.exec(lines[0])!;
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const start = ordered ? parseInt(first[2], 10) : 1;
  const el = h(ordered ? 'ol' : 'ul', ordered && start !== 1 ? { start: String(start) } : {});
  let item: string[] | null = null;
  const items: string[][] = [];
  for (const line of lines) {
    const m = ITEM.exec(line);
    if (m && m[1].length <= base + 1) {
      item = [m[3]];
      items.push(item);
    } else if (item) item.push(line.length > base ? line.slice(Math.min(line.search(/\S|$/), base + 2)) : line.trim());
  }
  for (const it of items) {
    const sub = it.findIndex((l, n) => n > 0 && ITEM.test(l));
    const own = (sub < 0 ? it : it.slice(0, sub)).join('\n');
    const li = h('li', {}, ...inline(own, ctx));
    if (sub > 0) li.append(listOf(it.slice(sub), ctx));
    el.append(li);
  }
  return el;
}

/** The blocks of a markdown text. */
function blocks(lines: string[], ctx: TemplateContext): HTMLElement[] {
  const out: HTMLElement[] = [];
  let i = 0;
  const blank = (l: string | undefined) => l === undefined || !l.trim();
  while (i < lines.length) {
    const line = lines[i];
    if (blank(line)) {
      i++;
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = FENCE.exec(line))) {
      const end = lines.findIndex((l, n) => n > i && l.trim().startsWith(m![1]));
      const body = lines.slice(i + 1, end < 0 ? lines.length : end);
      out.push(h('pre', {}, h('code', m[2] ? { 'data-lang': m[2] } : {}, body.join('\n'))));
      i = end < 0 ? lines.length : end + 1;
      continue;
    }
    if ((m = HEADING.exec(line))) {
      out.push(h(`h${m[1].length}`, {}, ...inline(m[2], ctx)));
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push(h('hr'));
      i++;
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && !blank(lines[i]) && (/^\s{0,3}>/.test(lines[i]) || quoted.length)) {
        if (!/^\s{0,3}>/.test(lines[i]) && (ITEM.test(lines[i]) || HEADING.test(lines[i]))) break;
        quoted.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      out.push(h('blockquote', {}, ...blocks(quoted, ctx)));
      continue;
    }
    if (line.includes('|') && TABLE_RULE.test(lines[i + 1] ?? '') && lines[i + 1].includes('-')) {
      const head = cells(line);
      const aligns = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : ''));
      const style = (n: number): Record<string, string> => (aligns[n] ? { style: `text-align:${aligns[n]}` } : {});
      const body: string[][] = [];
      i += 2;
      while (i < lines.length && !blank(lines[i]) && lines[i].includes('|')) body.push(cells(lines[i++]));
      out.push(
        h(
          'div',
          { class: 'md-table' },
          h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ...head.map((c, n) => h('th', style(n), ...inline(c, ctx))))),
            h('tbody', {}, ...body.map((r) => h('tr', {}, ...head.map((_, n) => h('td', style(n), ...inline(r[n] ?? '', ctx)))))),
          ),
        ),
      );
      continue;
    }
    if (ITEM.test(line)) {
      const indent = ITEM.exec(line)![1].length;
      const numbered = (l: string) => /\d/.test(ITEM.exec(l)![2]);
      const kind = numbered(line);
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i];
        // a bullet list and a numbered one side by side are two lists
        if (items.length && ITEM.test(l) && ITEM.exec(l)![1].length <= indent + 1 && numbered(l) !== kind) break;
        if (blank(l)) {
          // a blank line inside a list goes on when the next line is an item or indented under one
          const next = lines[i + 1];
          if (next !== undefined && (ITEM.test(next) || /^\s{2,}\S/.test(next)) && (ITEM.exec(next)?.[1].length ?? 99) >= indent) {
            i++;
            continue;
          }
          break;
        }
        if (!ITEM.test(l) && items.length && (HEADING.test(l) || FENCE.test(l) || RULE.test(l))) break;
        items.push(l);
        i++;
      }
      out.push(listOf(items, ctx));
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && !blank(lines[i])) {
      const l = lines[i];
      if (para.length && /^\s{0,3}(=+|-+)\s*$/.test(l)) {
        // a line of = or - under a line: the line was a heading
        out.push(h(l.includes('=') ? 'h1' : 'h2', {}, ...inline(para.join('\n'), ctx)));
        para.length = 0;
        i++;
        break;
      }
      if (para.length && (HEADING.test(l) || FENCE.test(l) || ITEM.test(l) || /^\s{0,3}>/.test(l) || RULE.test(l))) break;
      para.push(l);
      i++;
    }
    if (para.length) out.push(h('p', {}, ...inline(para.join('\n').trim(), ctx)));
  }
  return out;
}

/** The markdown as an element (`div.md`); the text is never read as HTML. */
export function markdown(text: string, ctx: TemplateContext): HTMLElement {
  const src = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  return h('div', { class: 'md' }, ...blocks(src.split('\n'), ctx));
}
