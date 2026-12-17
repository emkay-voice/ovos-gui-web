import { describe, expect, it } from 'vitest';
import { markdown } from '../src/markdown';
import { renderPage } from '../src/pages';
import { TEMPLATES } from '../src/templates';

const faults: string[] = [];
const ctx = { send: () => {}, fault: (m: string) => faults.push(m) };
const md = (t: string) => markdown(t, ctx);
const tags = (el: Element) => [...el.children].map((c) => c.tagName.toLowerCase());

describe('markdown on the screen', () => {
  it('headings, paragraphs, bold, italic, code', () => {
    const el = md('# Shopping list\n\nBuy **bread** and *milk* – `now`.\n\nSecond\nline');
    expect(tags(el)).toEqual(['h1', 'p', 'p']);
    expect(el.querySelector('strong')?.textContent).toBe('bread');
    expect(el.querySelector('em')?.textContent).toBe('milk');
    expect(el.querySelector('code')?.textContent).toBe('now');
    expect(el.children[2].textContent).toBe('Second line');
  });

  it('raw HTML is shown as text, never made', () => {
    const el = md('<b>x</b> <script>alert(1)</script> <img src=x onerror=alert(1)>\n\n**<i>y</i>**');
    expect(el.querySelector('b, script, i')).toBeNull();
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<script>alert(1)</script>');
    expect(el.querySelector('strong')?.textContent).toBe('<i>y</i>');
  });

  it('lists, numbered and nested', () => {
    const el = md('- milk\n- bread\n  - rye\n  - white\n- eggs\n\n3. three\n4. four');
    const [ul, ol] = [...el.children];
    expect(ul.tagName).toBe('UL');
    expect([...ul.children].map((li) => li.firstChild?.textContent)).toEqual(['milk', 'bread', 'eggs']);
    expect([...ul.querySelectorAll('li li')].map((li) => li.textContent)).toEqual(['rye', 'white']);
    expect(ol.tagName).toBe('OL');
    expect(ol.getAttribute('start')).toBe('3');
  });

  it('links only to http(s) and mailto, opened outside the screen; others stay text', () => {
    const el = md('[OVOS](https://openvoiceos.org) [bad](javascript:alert(1)) [mail](mailto:a@b.dk)');
    const links = [...el.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://openvoiceos.org', 'mailto:a@b.dk']);
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toContain('noopener');
    expect(el.textContent).toContain('bad');
  });

  it('pictures by the GUI-1 rule: http(s) and data:image only', () => {
    faults.length = 0;
    const el = md('![a cat](https://x.dk/cat.png) ![dot](data:image/png;base64,AAAA) ![no](file:///etc/passwd)');
    expect([...el.querySelectorAll('img')].map((i) => i.getAttribute('alt'))).toEqual(['a cat', 'dot']);
    expect(el.textContent).toContain('no');
    expect(faults.length).toBe(1);
  });

  it('tables, with alignment', () => {
    const el = md('| Day | °C |\n| --- | ---: |\n| Mon | 4 |\n| Tue | 6 |');
    expect([...el.querySelectorAll('th')].map((t) => t.textContent)).toEqual(['Day', '°C']);
    expect([...el.querySelectorAll('tbody tr')].map((r) => r.textContent)).toEqual(['Mon4', 'Tue6']);
    expect((el.querySelectorAll('td')[1] as HTMLElement).style.textAlign).toBe('right');
  });

  it('code blocks keep their lines and are not read further; quotes; a line across; underlined headings', () => {
    const el = md('```python\nprint("**hi**")\n<b>\n```\n\n> quoted *text*\n\n---\n\nTitle\n=====');
    expect(tags(el)).toEqual(['pre', 'blockquote', 'hr', 'h1']);
    expect(el.querySelector('pre code')?.textContent).toBe('print("**hi**")\n<b>');
    expect(el.querySelector('pre strong')).toBeNull();
    expect(el.querySelector('blockquote em')?.textContent).toBe('text');
  });

  it('escaped marks stay as they are; snake_case is not italic', () => {
    const el = md('\\*not italic\\* and my_var_name');
    expect(el.querySelector('em')).toBeNull();
    expect(el.textContent).toBe('*not italic* and my_var_name');
  });
});

describe('where markdown is drawn', () => {
  it('SYSTEM_text with format markdown; without it the text is plain', () => {
    const shown = TEMPLATES.SYSTEM_text({ title: 'List', text: '- a\n- **b**', format: 'markdown' }, ctx);
    expect(shown.querySelector('.md li strong')?.textContent).toBe('b');
    const plain = TEMPLATES.SYSTEM_text({ text: '- a\n- **b**' }, ctx);
    expect(plain.querySelector('.md')).toBeNull();
    expect(plain.textContent).toContain('**b**');
  });

  it('a markdown part on a page, bound first', () => {
    const el = renderPage({ format: 'ovos-page/1', children: [{ type: 'markdown', text: '## {{title}}\n\n- {{item}}' }] }, { title: 'Hi', item: '<b>x</b>' }, ctx);
    expect(el.querySelector('h2')?.textContent).toBe('Hi');
    expect(el.querySelector('li')?.textContent).toBe('<b>x</b>');
    expect(el.querySelector('b')).toBeNull();
  });
});
