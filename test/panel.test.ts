import { describe, expect, it, vi } from 'vitest';
import { type PanelClient, PanelError, type PanelPage } from '../src/panel/client';
import { drawPanelPage, labelKey } from '../src/panel/draw';
import { iconUrl, menuOf, pinnedOf } from '../src/panel/menu';

/** A panel that answers from a table, and keeps what it was asked. */
function fake(answers: Record<string, unknown> = {}) {
  const asked: { how: string; path: string; body?: unknown }[] = [];
  const reply = (key: string) => {
    const a = answers[key];
    if (a instanceof Error) return Promise.reject(a);
    return Promise.resolve(a ?? {});
  };
  const client: PanelClient = {
    page: vi.fn(),
    post: (_id, path, body) => {
      asked.push({ how: 'post', path, body });
      const ref = (body as { ref?: string })?.ref ?? '';
      return reply(`${path} ${ref}`);
    },
    get: (_id, path) => {
      asked.push({ how: 'get', path });
      return reply(path.split('&')[0]);
    },
    upload: () => Promise.resolve({}),
    download: () => Promise.resolve({ blob: new Blob(['x']), name: 'x.mid' }),
    nav: () => Promise.resolve({ groups: [], pages: [] }),
    strings: () => Promise.resolve({}),
    url: (p) => `/panel/${p}`,
  };
  return { client, asked };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function page(blocks: PanelPage['page']['blocks'], en: Record<string, string> = {}): PanelPage {
  return { page: { id: 'jamband', blocks, en }, strings: { 'jamband.intro': 'Spil med' } };
}

describe('a described page on the screen', () => {
  it('text in the reader’s language, then English, then the key; steps numbered', () => {
    const { client } = fake();
    const d = drawPanelPage(client, page([{ type: 'text', ref: 'b0', text: 'jamband.intro' }, { type: 'text', ref: 'b1', steps: ['jamband.s1', { key: 'jamband.s2', en: 'Two' }] }], { 'jamband.s1': 'One' }), { lang: 'da-DK' });
    expect(d.el.textContent).toContain('Spil med');
    expect([...d.el.querySelectorAll('.cp-steps li')].map((l) => l.textContent)).toEqual(['One', 'Two']);
  });

  it('a list asks its query, fills its templates, and a row’s action sends the row’s key', async () => {
    const { client, asked } = fake({
      '/query b1': { jams: [{ id: 'j1', name: 'Blues', saved: 0, style: 'blues' }, { id: 'j2', name: '<b>x</b>' }] },
    });
    const d = drawPanelPage(
      client,
      page([{ type: 'list', ref: 'b1', items: 'jams', title: '{name}', meta: 'jamband.meta', actions: [{ ref: 'b1.a0', label: 'common.play', send: 'ovos.jamband.jams.play' }] }], { 'jamband.meta': 'a {style@jamband.style} jam' }),
      { lang: 'en-US', common: { 'jamband.style.blues': 'blues' } },
    );
    await flush();
    const rows = [...d.el.querySelectorAll('.cp-list li')];
    expect(rows.map((r) => r.querySelector('.cp-title')?.textContent)).toEqual(['Blues', '<b>x</b>']);
    expect(d.el.querySelector('b')).toBeNull(); // an answer is text, never HTML
    expect(rows[0].querySelector('.cp-meta')?.textContent).toBe('a blues jam');
    (rows[0].querySelector('button') as HTMLButtonElement).click();
    await flush();
    expect(asked.find((a) => a.path === '/act')).toEqual({ how: 'post', path: '/act', body: { ref: 'b1.a0', key: 'j1', params: {} } });
    expect(d.el.querySelector('.cp-msg')?.textContent).toBe('Done.');
  });

  it('a package the page offers is installed by the panel, at an address of its own', async () => {
    const { client, asked } = fake({ '/query b0': { items: [{ package: 'ovos-radio-provider-dr', name: 'DR', text: 'P1' }] } });
    const d = drawPanelPage(
      client,
      page([{ type: 'list', ref: 'b0', key: 'package', title: '{name}', text: '{text}', hide_empty: true, actions: [{ ref: 'b0.a0', label: 'radio.get', install: true, privileged: true }] }]),
      { lang: 'en-US' },
    );
    await flush();
    (d.el.querySelector('.cp-list button') as HTMLButtonElement).click();
    await flush();
    expect(asked.find((a) => a.path.startsWith('/act'))).toEqual({ how: 'post', path: '/act-install', body: { ref: 'b0.a0', key: 'ovos-radio-provider-dr', params: {} } });
  });

  it('a host does a button itself in the tap (full screen needs the tap), and then nothing goes to the panel', async () => {
    const { client, asked } = fake();
    const seen: string[] = [];
    const d = drawPanelPage(
      client,
      page([{ type: 'actions', ref: 'b0', actions: [
        { ref: 'b0.a0', label: 'x.full', send: 'emkay.screen.full', data: { on: true } },
        { ref: 'b0.a1', label: 'x.test', send: 'emkay.sound.test' },
      ] }]),
      { lang: 'en', onTap: (send, sent) => { seen.push(`${send} ${JSON.stringify(sent.data ?? null)}`); return send === 'emkay.screen.full'; } },
    );
    const [full, test] = [...d.el.querySelectorAll('button')] as HTMLButtonElement[];
    full.click();
    expect(seen).toEqual(['emkay.screen.full {"on":true}']); // in the click, not after an answer
    await flush();
    expect(asked).toEqual([]);
    expect(d.el.querySelector('.cp-msg')?.textContent).toBe('Done.');
    test.click();
    await flush();
    expect(asked.map((a) => (a.body as { ref: string }).ref)).toEqual(['b0.a1']);
  });

  it('asks on the page before an action that says confirm – and a word to type for what can’t be undone', async () => {
    const { client, asked } = fake();
    const d = drawPanelPage(
      client,
      page([{ type: 'actions', ref: 'b0', actions: [{ ref: 'b0.a0', label: 'x.wipe', send: 'ovos.x.reset', confirm: 'x.sure', confirm_text: 'RESET' }] }], { 'x.wipe': 'Wipe', 'x.sure': 'Type RESET' }),
      { lang: 'en' },
    );
    document.body.append(d.el);
    const wipe = d.el.querySelector('button') as HTMLButtonElement;
    expect(wipe.className).toBe('danger');
    wipe.click();
    const ask = d.el.querySelector('.cp-ask') as HTMLElement;
    expect(ask.textContent).toContain('Type RESET');
    (ask.querySelector('input') as HTMLInputElement).value = 'nope';
    (ask.querySelector('button') as HTMLButtonElement).click();
    await flush();
    expect(asked).toEqual([]);
    expect(d.el.querySelector('.cp-msg')?.textContent).toContain('did not match');
    wipe.click();
    (d.el.querySelector('.cp-ask input') as HTMLInputElement).value = 'RESET';
    (d.el.querySelector('.cp-ask button') as HTMLButtonElement).click();
    await flush();
    expect(asked[0].path).toBe('/act');
    d.el.remove();
  });

  it('a form reads its values, shows a field for one value of another, and saves only what is filled', async () => {
    const { client, asked } = fake({ '/form?ref=b2.form': { values: { synth: 'port', port: 'Out 1', pw: { set: true }, loud: 0.5 } } });
    const d = drawPanelPage(
      client,
      page([
        {
          type: 'form',
          ref: 'b2',
          fields: [
            { name: 'synth', type: 'select', label: 'x.synth', options: [{ value: 'builtin', label: 'x.b' }, { value: 'port', label: 'x.p' }] },
            { name: 'port', label: 'x.port', show_when: { field: 'synth', value: 'port' }, required: true },
            { name: 'pw', type: 'password', label: 'x.pw' },
            { name: 'loud', type: 'slider', min: 0, max: 1, step: 0.1, label: 'x.loud' },
          ],
          save: { config: 'PHAL.x' },
        },
      ]),
      { lang: 'en' },
    );
    await flush();
    const port = d.el.querySelectorAll('.cp-field')[1] as HTMLElement;
    expect(port.hidden).toBe(false);
    expect((d.el.querySelector('input[type=password]') as HTMLInputElement).placeholder).toContain('password is set');
    expect(d.el.querySelector('output')?.textContent).toBe('50 %');
    const sel = d.el.querySelector('select') as HTMLSelectElement;
    sel.value = 'builtin';
    sel.dispatchEvent(new Event('change'));
    expect(port.hidden).toBe(true);
    (d.el.querySelector('.row button') as HTMLButtonElement).click();
    await flush();
    expect(asked.at(-1)).toEqual({ how: 'post', path: '/form', body: { ref: 'b2.form', values: { synth: 'builtin', port: 'Out 1', loud: 0.5 } } });
  });

  it('a list with a search box: the text goes with its query, and the rows narrow here too', async () => {
    const { client, asked } = fake({ '/query b0': { items: [{ id: 'a', name: 'Date Time' }, { id: 'b', name: 'Hello World' }] } });
    const d = drawPanelPage(client, page([{ type: 'list', ref: 'b0', query: 'ovos.p.list', key: 'id', title: '{name}', search: true }]), { lang: 'en' });
    await flush();
    const box = d.el.querySelector('input.cp-search') as HTMLInputElement;
    expect(box).not.toBeNull();
    expect(d.el.querySelectorAll('.cp-list li').length).toBe(2);
    box.value = 'date';
    box.dispatchEvent(new Event('input'));
    await new Promise((r) => setTimeout(r, 350));
    await flush();
    expect([...d.el.querySelectorAll('.cp-list li .cp-title')].map((n) => n.textContent)).toEqual(['Date Time']);
    expect((asked.at(-1)!.body as { params: Record<string, string> }).params.search).toBe('date');
    // the box is the same one: typing goes on
    expect(d.el.querySelector('input.cp-search')).toBe(box);
    d.stop();
  });

  it('a job: how far a long task is, its last lines folded, and how it went', async () => {
    const answers: Record<string, unknown> = {
      '/query b0': { state: 'running', text: 'job.install.running', package: 'ovos-x', progress: null, lines: ['Collecting ovos-x'] },
    };
    const { client } = fake(answers);
    const d = drawPanelPage(client, page([{ type: 'job', ref: 'b0', query: 'ovos.p.job' }], { 'job.install.running': 'Installing {package} …', 'job.install.done': '{package} is installed.' }), { lang: 'en' });
    await flush();
    const card = d.el.querySelector('.cp-job') as HTMLElement;
    expect(card.hidden).toBe(false);
    expect(card.querySelector('p')!.textContent).toBe('Installing ovos-x …');
    expect((card.querySelector('progress') as HTMLProgressElement).hidden).toBe(false);
    expect(card.querySelector('pre')!.textContent).toBe('Collecting ovos-x');
    answers['/query b0'] = { state: 'done', text: 'job.install.done', package: 'ovos-x', lines: [] };
    d.reload();
    await flush();
    // a running job is asked by its timer, not by a reload
    expect(card.querySelector('p')!.textContent).toBe('Installing ovos-x …');
    answers['/query b0'] = { state: 'idle' };
    d.stop();
  });

  it('a text with a link: under it, opened outside the screen, http(s) only', () => {
    const { client } = fake();
    const d = drawPanelPage(client, page([
      { type: 'text', ref: 'b0', text: 'x.release', link: { url: 'https://github.com/emkay-voice/emkay/releases', label: { key: 'x.notes', en: 'Release notes' } } },
      { type: 'text', ref: 'b1', text: 'x.bad', link: { url: 'javascript:alert(1)' } },
    ]), { lang: 'en' });
    const links = [...d.el.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel])).toEqual([
      ['Release notes', 'https://github.com/emkay-voice/emkay/releases', '_blank', 'noopener noreferrer'],
    ]);
  });

  it('a button whose answer is an address: opened in the tap, sent there once it comes; a link where no window opens; the host may open it', async () => {
    const answers = { '/act b0.a0': { login: { url: 'https://ha.local:8123/auth?x=1' } }, '/act b0.a1': { url: 'javascript:alert(1)' } };
    const blocks = [{ type: 'actions', ref: 'b0', actions: [
      { ref: 'b0.a0', label: { key: 'x.login', en: 'Log in' }, send: 'ovos.x.login', open: 'login.url' },
      { ref: 'b0.a1', label: 'x.bad', send: 'ovos.x.bad', open: 'url' },
    ] }];
    const win = { opener: {}, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    let d = drawPanelPage(fake(answers).client, page(blocks), { lang: 'en' });
    let buttons = [...d.el.querySelectorAll('button')] as HTMLButtonElement[];
    buttons[0].click();
    expect(open).toHaveBeenCalledTimes(1); // in the tap
    await flush();
    expect(win.location.href).toBe('https://ha.local:8123/auth?x=1');
    expect(win.opener).toBeNull();
    buttons[1].click();
    await flush();
    expect(win.close).toHaveBeenCalled(); // not http(s): nothing is opened

    open.mockReturnValue(null); // a browser that opens no window
    d = drawPanelPage(fake(answers).client, page(blocks), { lang: 'en' });
    (d.el.querySelector('button') as HTMLButtonElement).click();
    await flush();
    const a = d.el.querySelector('a.cp-open') as HTMLAnchorElement;
    expect([a.textContent, a.getAttribute('href'), a.target]).toEqual(['Log in ↗', 'https://ha.local:8123/auth?x=1', '_blank']);

    open.mockClear();
    const onOpen = vi.fn(() => true);
    d = drawPanelPage(fake(answers).client, page(blocks), { lang: 'en', onOpen });
    (d.el.querySelector('button') as HTMLButtonElement).click();
    await flush();
    expect(open).not.toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledWith('https://ha.local:8123/auth?x=1');
    open.mockRestore();
  });

  it('locked: the buttons that need the token are greyed out, with a bar that unlocks; open ones stay', async () => {
    const { client } = fake();
    let open = false;
    const d = drawPanelPage(client, page([
      { type: 'actions', ref: 'b0', actions: [
        { ref: 'b0.a0', label: 'x.start', send: 'ovos.x.start' },
        { ref: 'b0.a1', label: 'x.peek', send: 'ovos.x.peek', privileged: false },
      ] },
    ]), { lang: 'en', canChange: () => open, onUnlock: () => (open = true) });
    const [start, peek] = [...d.el.querySelectorAll('.actions button, .cp-page > section button')].filter((b) => !b.closest('.cp-lockbar')) as HTMLButtonElement[];
    const bar = d.el.querySelector('.cp-lockbar') as HTMLElement;
    expect(start.disabled).toBe(true);
    expect(peek.disabled).toBe(false);
    expect(bar.hidden).toBe(false);
    (bar.querySelector('button') as HTMLButtonElement).click();
    await flush();
    expect(start.disabled).toBe(false);
    expect(bar.hidden).toBe(true);
  });

  it('a time field is the browser’s time picker, and its value is sent as it is', async () => {
    const { client, asked } = fake({ '/form?ref=b0.form': { values: { from: '22:00' } } });
    const d = drawPanelPage(client, page([{ type: 'form', ref: 'b0', fields: [{ name: 'from', type: 'time', label: 'x.from' }], save: { send: 'ovos.x.save' } }]), { lang: 'en' });
    await flush();
    const t = d.el.querySelector('input[type=time]') as HTMLInputElement;
    expect(t.value).toBe('22:00');
    t.value = '21:30';
    (d.el.querySelector('.row button') as HTMLButtonElement).click();
    await flush();
    expect(asked.at(-1)).toEqual({ how: 'post', path: '/form', body: { ref: 'b0.form', values: { from: '21:30' } } });
  });

  it('only some blocks of a page: one part of a long page for a simple menu', () => {
    const { client } = fake();
    const d = drawPanelPage(
      client,
      page([
        { type: 'text', ref: 'b0', text: 'x.intro' },
        { type: 'text', ref: 'b1', text: { key: 'x.sound.intro', en: 'Which microphone' } },
        { type: 'actions', ref: 'b2', heading: { key: 'x.sound', en: 'Sound' }, actions: [{ ref: 'b2.a0', label: 'x.test', send: 'ovos.x.test' }] },
        { type: 'actions', ref: 'b3', heading: 'x.sensors', actions: [{ ref: 'b3.a0', label: 'x.on', send: 'ovos.x.on' }] },
      ]),
      { lang: 'en', only: (b) => labelKey(b.heading) === 'x.sound' || labelKey(b.text) === 'x.sound.intro' },
    );
    expect(d.el.textContent).toContain('Which microphone');
    expect(d.el.textContent).toContain('Sound');
    expect(d.el.querySelectorAll('button').length).toBe(1);
    expect(d.el.textContent).not.toContain('x.intro');
  });

  it('a locked change says so, and the host hears it', async () => {
    const onLocked = vi.fn();
    const { client } = fake({ '/act b0.a0': new PanelError(403, 'token') });
    const d = drawPanelPage(client, page([{ type: 'actions', ref: 'b0', actions: [{ ref: 'b0.a0', label: 'x', send: 'ovos.x.go' }] }]), { lang: 'en', onLocked });
    (d.el.querySelector('button') as HTMLButtonElement).click();
    await flush();
    expect(onLocked).toHaveBeenCalled();
    expect(d.el.querySelector('.cp-msg')?.textContent).toContain('locked');
  });

  it('a status shown only for a state, a choice sent with every query, advanced folded, an unknown block said', async () => {
    const { client, asked } = fake({ '/query b1': { playing: true, title: 'Song' } });
    const d = drawPanelPage(
      client,
      page([
        { type: 'choice', ref: 'b0', param: 'period', options: [{ value: 'today', label: 'x.t' }, { value: 'week', label: 'x.w' }] },
        { type: 'status', ref: 'b1', query: 'ovos.x.now', show: 'playing', rows: [{ label: 'x.title', value: '{title}' }] },
        { type: 'hologram', ref: 'b2' },
        { type: 'text', ref: 'b3', text: 'x.more', advanced: true },
      ]),
      { lang: 'en' },
    );
    await flush();
    expect((d.el.querySelector('.card') as HTMLElement).hidden).toBe(false);
    expect(d.el.querySelector('dd')?.textContent).toBe('Song');
    expect(d.el.textContent).toContain('needs a newer version');
    expect(d.el.querySelector('details.cp-advanced')?.textContent).toContain('x.more');
    (d.el.querySelectorAll('.tabs button')[1] as HTMLButtonElement).click();
    await flush();
    expect(asked.at(-1)).toEqual({ how: 'post', path: '/query', body: { ref: 'b1', params: { period: 'week' } } });
    d.stop();
  });
});

describe('the panel’s menu', () => {
  it('groups in order with their names, pinned first, advanced folded, a tap opens', () => {
    const { client } = fake();
    const onOpen = vi.fn();
    const nav = {
      groups: [
        { id: 'music', key: 'nav.group.music', label: 'Music', level: 'everyday' },
        { id: 'device', key: 'nav.group.device', label: 'Device', level: 'advanced' },
        { id: 'empty', label: 'Empty' },
      ],
      pages: [
        { id: 'jamband', path: '/jamband', key: 'jamband.title', label: 'Jam band', group: 'music', icon: '/pages/jamband/icon.svg' },
        { id: 'sound', path: '/sound', key: 'nav.sound', label: 'Sound', group: 'device' },
      ],
      pinned: ['sound'],
    };
    const m = menuOf(client, nav, { 'nav.group.music': 'Musik', 'jamband.title': 'Jamband' }, { lang: 'da', onOpen });
    const headings = [...m.querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toEqual(['Favourites', 'Musik', 'Device']);
    expect(m.querySelector('details.cp-more')?.textContent).toContain('Sound');
    expect((m.querySelector('[data-page=jamband] .cp-icon') as HTMLElement).style.getPropertyValue('--icon')).toContain('/panel/pages/jamband/icon.svg');
    (m.querySelector('.cp-group:nth-of-type(2) [data-page=jamband]') as HTMLButtonElement).click();
    expect(onOpen).toHaveBeenCalledWith(nav.pages[0]);
  });
});

describe('a screen that lists only the pages it draws (webui.screen.frame_pages)', () => {
  const nav = (frame?: 'list' | 'one') => ({
    groups: [
      { id: 'voice', label: 'Voice', level: 'everyday' },
      { id: 'tools', label: 'Tools', level: 'advanced' },
    ],
    pages: [
      { id: 'voice', path: '/voice', label: 'Voice', group: 'voice', described: true },
      { id: 'about', path: '/about', label: 'About', group: 'voice' },
      { id: 'intents', path: '/intents', label: 'Intents', group: 'tools' },
    ],
    ...(frame ? { screen: { frame_pages: frame } } : {}),
  });
  const ids = (m: HTMLElement) => [...m.querySelectorAll('.cp-row')].map((b) => (b as HTMLElement).dataset.page);

  it('"one": only the described pages, then one row that opens the whole panel', () => {
    const { client } = fake();
    const whole = vi.fn();
    const m = menuOf(client, nav('one'), {}, { lang: 'da', onOpen: vi.fn(), wholePanel: { label: 'OVOS-kontrolpanel', image: 'menu/panel.svg', onOpen: whole } });
    expect(ids(m)).toEqual(['voice', '']);
    expect(m.querySelector('details.cp-more')).toBeNull();
    const row = m.querySelector('.cp-whole') as HTMLButtonElement;
    expect(row.textContent).toContain('OVOS-kontrolpanel');
    expect(row.querySelector('img')?.getAttribute('src')).toBe('menu/panel.svg');
    row.click();
    expect(whole).toHaveBeenCalled();
  });

  it('"list", none, or a host without a frame: every page, as before', () => {
    const { client } = fake();
    const wholePanel = { label: 'Panel', onOpen: vi.fn() };
    expect(ids(menuOf(client, nav('list'), {}, { lang: 'da', onOpen: vi.fn(), wholePanel }))).toEqual(['voice', 'about', 'intents']);
    expect(ids(menuOf(client, nav(), {}, { lang: 'da', onOpen: vi.fn(), wholePanel }))).toEqual(['voice', 'about', 'intents']);
    expect(ids(menuOf(client, nav('one'), {}, { lang: 'da', onOpen: vi.fn() }))).toEqual(['voice', 'about', 'intents']);
  });
});

describe('the pinned pages as a host’s settings', () => {
  it('in the panel’s order, at most max, with the host’s look, and the whole menu last', () => {
    const { client } = fake();
    const onOpen = vi.fn();
    const all = vi.fn();
    const page = (id: string) => ({ id, path: `/${id}`, label: id.toUpperCase(), group: 'g' });
    const nav = { groups: [], pages: ['a', 'b', 'c', 'd'].map(page), pinned: ['c', 'gone', 'a', 'b', 'd'] };
    const m = pinnedOf(client, nav, {}, {
      lang: 'da', onOpen, max: 2,
      all: { label: 'Alle indstillinger', onOpen: all },
      look: (p) => (p.id === 'a' ? { label: 'Lyd', image: 'menu/sound.svg', hint: 'tændt' } : p.id === 'c' ? { hidden: true } : null),
    });
    const tiles = [...m.querySelectorAll('.cp-tile')];
    expect(tiles.map((b) => (b as HTMLElement).dataset.page ?? 'all')).toEqual(['a', 'b', 'all']);
    expect(tiles[0].textContent).toContain('Lyd');
    expect(tiles[0].textContent).toContain('tændt');
    expect((tiles[0].querySelector('img') as HTMLImageElement).getAttribute('src')).toBe('menu/sound.svg');
    (tiles[1] as HTMLButtonElement).click();
    expect(onOpen).toHaveBeenCalledWith(nav.pages[1]);
    (tiles[2] as HTMLButtonElement).click();
    expect(all).toHaveBeenCalled();
  });
});

describe('the menu’s icons', () => {
  const client = { url: (p: string) => `panel/${p}` } as unknown as Parameters<typeof iconUrl>[0];
  it('a page’s data: SVG as it is, the panel’s own files under the panel, and the stand-in for none or anything else', () => {
    const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    expect(iconUrl(client, svg)).toBe(svg);
    expect(iconUrl(client, '/static/nav/page-skill.svg')).toBe('panel/static/nav/page-skill.svg');
    expect(iconUrl(client, '/api/skillinfo/ovos-skill-x/icon')).toBe('panel/api/skillinfo/ovos-skill-x/icon');
    for (const bad of [null, '', 'javascript:x', 'data:text/html;base64,AAAA', '/static/../x.svg', 'https://x.dk/i.svg'])
      expect(iconUrl(client, bad)).toBe('panel/static/nav/page-plugin.svg');
  });
});
