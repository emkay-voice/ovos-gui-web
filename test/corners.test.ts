// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Json } from '../src/gui1/frames';
import type { Channel } from '../src/gui1/legacy';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { LegacyBridge } = await import('../src/gui1/legacy');
const { Shell } = await import('../src/shell');
const { CHIP_WORDS } = await import('../src/corners/words-table');
const { chipWords, chipLang } = await import('../src/corners/words');
const { summarize, Questions, createHappenedChip, happenedPage } = await import('../src/corners/happened');
const { createListenChip, partOf, wherePage } = await import('../src/corners/listen');
const { addressOf, mountCorners, parseCorners, registerCorner } = await import('../src/corners');

class FakeChannel implements Channel {
  sent: Json[] = [];
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  async open() {}
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {}
  push(m: object) {
    this.onMessage(JSON.stringify(m));
  }
}

/** A display as the corners see it: the shell, the bus, a page. */
function fakeDisplay() {
  const root = document.createElement('div');
  const listeners = new Set<(topic: string, data: Json) => void>();
  const sent: { type: string; data: Json }[] = [];
  const pages: { el: HTMLElement; title?: string }[] = [];
  const display = {
    shell: new Shell(root),
    onBus: (fn: (topic: string, data: Json) => void) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    sendBus: (type: string, data: Json = {}) => (sent.push({ type, data }), true),
    showPage: (el: HTMLElement, o: { title?: string } = {}) => (pages.push({ el, title: o.title }), () => {}),
  };
  const bus = (topic: string, data: Json = {}) => listeners.forEach((fn) => fn(topic, data));
  return { root, display: display as never, bus, sent, pages };
}

describe('the chips’ words', () => {
  it('has every line in all 14 languages', () => {
    const langs = Object.keys(CHIP_WORDS);
    expect(langs).toHaveLength(14);
    for (const l of langs) expect(Object.keys(CHIP_WORDS[l]).sort()).toEqual(Object.keys(CHIP_WORDS.en).sort());
  });

  it('finds a language by its code, a close one, or English', () => {
    expect(chipLang('da-DK')).toBe('da');
    expect(chipLang('pt_PT')).toBe('pt-pt');
    expect(chipLang('pt')).toBe('pt-br');
    expect(chipLang('nn')).toBe('nb');
    expect(chipLang('ja')).toBe('en');
    expect(chipWords('da')('privacy.external', { host: 'x.org' })).toBe('Sender til x.org');
  });
});

describe('what happened', () => {
  it('summarizes a question with legacy or ovos.* names alike', () => {
    const legacy = summarize([
      { t: 0, msg: { type: 'recognizer_loop:utterance', data: { utterances: ['what time is it'] } } },
      { t: 100, msg: { type: 'ovos.intent.matched', data: { skill_id: 'ovos-skill-date-time.openvoiceos', pipeline_id: 'padatious_high' } } },
      { t: 1500, msg: { type: 'speak', data: { utterance: 'Ten past nine', meta: { skill: 'ovos-skill-date-time.openvoiceos' } } } },
    ]);
    expect(legacy).toEqual({ text: 'what time is it', outcome: 'answered', by: { kind: 'skill', skill: 'ovos-skill-date-time.openvoiceos' }, seconds: 1.5 });
    const spec = summarize([
      { t: 0, msg: { type: 'ovos.utterance.handle', data: { utterances: ['blah'] } } },
      { t: 50, msg: { type: 'ovos.skills.fallback.ovos-skill-fallback-unknown.openvoiceos.start' } },
      { t: 90, msg: { type: 'ovos.utterance.speak', data: { utterance: 'I don’t know', meta: { skill: 'ovos-skill-fallback-unknown.openvoiceos' } } } },
    ]);
    expect(spec.outcome).toBe('unmatched');
    expect(summarize([{ t: 0, msg: { type: 'mycroft.skill.handler.error', data: {} } }]).outcome).toBe('error');
  });

  it('opens the chip after a question that came from the house (HiveMind: only what was heard and said)', () => {
    vi.useFakeTimers();
    const { root, display, bus, pages } = fakeDisplay();
    mountCorners(display, 'activity', { lang: 'da' });
    const chip = root.querySelector('.slot-top-left .gui-chip') as HTMLButtonElement;
    expect(chip.className).toBe('gui-chip happened');
    // the device's own listener heard it; the house answered; the bridge put the answer on this bus
    bus('recognizer_loop:record_begin');
    bus('recognizer_loop:utterance', { utterances: ['hvad er klokken'] });
    bus('speak', { utterance: 'Den er ti over ni' });
    expect(chip.className).toBe('gui-chip happened open answered');
    expect(chip.textContent).toContain('“hvad er klokken”');
    vi.advanceTimersByTime(5100);
    expect(chip.className).toBe('gui-chip happened answered');
    chip.click();
    expect(pages[0].title).toBe('Hvad skete der?');
    expect(pages[0].el.textContent).toContain('Den er ti over ni');
    vi.useRealTimers();
  });

  it('keeps the last questions, and a second line said to one question is not a new chip', () => {
    const done: string[] = [];
    const q = new Questions((s) => done.push(`${s.text}:${s.outcome}`), 2);
    for (const text of ['a', 'b', 'c']) {
      q.push('ovos.utterance.handle', { utterances: [text] });
      q.push('ovos.utterance.speak', { utterance: 'one' });
      q.push('ovos.utterance.speak', { utterance: 'two' });
    }
    expect(done).toEqual(['a:answered', 'b:answered', 'c:answered']);
    expect(q.list.map((x) => x.events.length)).toEqual([3, 3]);
    // something said long after (a timer rings) is not part of the last question
    q.push('ovos.utterance.speak', { utterance: 'time is up' }, Date.now() + 20000);
    expect(q.list[1].events).toHaveLength(3);
    expect(happenedPage(chipWords('en'), []).textContent).toBe('Nothing yet. Say something.');
  });

  it('speaks the host’s words', () => {
    const chip = createHappenedChip({ t: (k) => `[${k}]` });
    chip.start();
    chip.show({ text: '', outcome: 'unmatched' });
    expect(chip.el.className).toBe('gui-chip happened open unmatched');
    expect(chip.el.querySelector('.happened-label')!.textContent).toBe('[happened.unmatched]');
  });
});

describe('where it listens', () => {
  it('opens while listening and speaking, and says where that goes', () => {
    vi.useFakeTimers();
    const { root, display, bus, sent, pages } = fakeDisplay();
    mountCorners(display, 'listen', { lang: 'da', options: { hear: 'house', voice: 'house', think: 'house' } });
    const chip = root.querySelector('.slot-top-right .gui-chip') as HTMLButtonElement;
    expect(chip.className).toBe('gui-chip listen house');
    bus('recognizer_loop:record_begin');
    expect(chip.className).toBe('gui-chip listen house open');
    expect(chip.textContent!.trim()).toBe('I dit hjem');
    bus('recognizer_loop:record_end');
    vi.advanceTimersByTime(900);
    expect(chip.className).toBe('gui-chip listen house');
    // local only, as ovos-PHAL-plugin-netpolicy says it (asked when the bus is there)
    vi.advanceTimersByTime(2000);
    expect(sent.map((s) => s.type)).toContain('ovos.local_only.status');
    bus('ovos.local_only.status.response', { enabled: true });
    expect(chip.className).toContain(' local');
    expect(chip.textContent).toContain('Kun lokalt');
    vi.advanceTimersByTime(3100);
    // a service says where things go now
    bus('ovos.gui-web.where', { hear: { what: 'server', host: 'stt.example.org' }, local_only: false, room: true });
    expect(chip.className).toBe('gui-chip listen external room');
    bus('ovos.listener.record.started');
    expect(chip.className).toContain('external open');
    expect(chip.textContent).toContain('stt.example.org');
    chip.click();
    expect(pages[0].title).toBe('Hvor den hører, taler og tænker');
    vi.useRealTimers();
  });

  it('reads where from words', () => {
    expect(partOf('house')).toEqual({ what: 'house' });
    expect(partOf('own:nas.local')).toEqual({ what: 'own', host: 'nas.local' });
    expect(partOf('192.168.1.9')).toEqual({ what: 'own', host: '192.168.1.9' });
    expect(partOf('stt.example.org')).toEqual({ what: 'server', host: 'stt.example.org' });
    expect(partOf('')).toBeNull();
  });

  it('shows the furthest place at rest, and lists all three on its page', () => {
    const t = chipWords('en');
    const chip = createListenChip({ t, parts: { think: { what: 'server', host: 'llm.example.com' } } });
    chip.start();
    expect(chip.el.className).toBe('gui-chip listen external');
    expect(wherePage(t, chip).textContent).toContain('Sending to llm.example.com');
  });
});

describe('corners as a spec', () => {
  it('reads names and places, and takes chips of a host’s own', () => {
    expect(parseCorners('listen, activity@bottom-left,x@nowhere')).toEqual([{ name: 'listen' }, { name: 'activity', slot: 'bottom-left' }, { name: 'x' }]);
    expect(parseCorners('listen>page:emkay-where,activity>menu@bottom-left,help>pages:a+b@top')).toEqual([
      { name: 'listen', open: 'page:emkay-where' }, { name: 'activity', open: 'menu', slot: 'bottom-left' },
      { name: 'help', open: 'pages:a+b', slot: 'top' },
    ]);
    registerCorner('clock', () => ({ el: Object.assign(document.createElement('span'), { className: 'clock' }), slot: 'top' }));
    const { root, display } = fakeDisplay();
    const off = mountCorners(display, 'clock,nothing');
    expect(root.querySelector('.slot-top .clock')).not.toBeNull();
    off();
    expect(root.querySelector('.clock')).toBeNull();
  });
});

describe('corners as data', () => {
  it('places chips and the settings shell’s buttons from one spec, the buttons only where something opens them', () => {
    const opened: string[] = [];
    const { root, display } = fakeDisplay();
    mountCorners(display, 'activity,settings,page:privacy@top-left,pages:voice+device', {
      lang: 'en',
      open: (name) => () => void opened.push(name),
    });
    expect(root.querySelector('.slot-top-left .gui-chip.happened')).not.toBeNull();
    const icons = [...root.querySelectorAll('.shell-icon')] as HTMLButtonElement[];
    // in the document, the top-left place comes first
    expect(icons.map((i) => [i.parentElement!.dataset.slot, i.textContent])).toEqual([
      ['top-left', '▤'], ['top-right', '⚙'], ['top-right', '▤'],
    ]);
    icons.forEach((i) => i.click());
    expect(opened).toEqual(['page:privacy', 'settings', 'pages:voice+device']);
    // the standalone app has no control panel: only the chips
    const bare = fakeDisplay();
    mountCorners(bare.display, 'activity,settings');
    expect(bare.root.querySelectorAll('.shell-icon')).toHaveLength(0);
    expect(bare.root.querySelectorAll('.gui-chip')).toHaveLength(1);
  });

  it('opens an address, with {here} as the screen\'s own', () => {
    expect(addressOf('http://127.0.0.1/?back={here}', 'http://127.0.0.1:8099/?a=1&b=2'))
      .toBe('http://127.0.0.1/?back=http%3A%2F%2F127.0.0.1%3A8099%2F%3Fa%3D1%26b%3D2');
    expect(addressOf('https://example.org/')).toBe('https://example.org/');
  });

  it('has a button say something on the bus (send:), also from a list as JSON in the address', () => {
    expect(parseCorners('home>send:ovos.homepanel.show@bottom-left')).toEqual([
      { name: 'home', open: 'send:ovos.homepanel.show', slot: 'bottom-left' },
    ]);
    const json = JSON.stringify([{ name: 'home', slot: 'bottom-left', icon: '⌂', label: 'The house’s buttons', open: 'send:ovos.homepanel.show' }, { name: 'activity' }]);
    expect(parseCorners(json)).toEqual([
      { name: 'home', slot: 'bottom-left', icon: '⌂', label: 'The house’s buttons', open: 'send:ovos.homepanel.show' }, { name: 'activity' },
    ]);
    expect(parseCorners('[not json')).toEqual([]);
    const { root, display, sent } = fakeDisplay();
    mountCorners(display, json, { lang: 'en' });
    const home = root.querySelector('.slot-bottom-left .shell-icon') as HTMLElement;
    expect(home.getAttribute('aria-label')).toBe('The house’s buttons');
    expect(home.textContent).toBe('⌂');
    home.click();
    expect(sent).toEqual([{ type: 'ovos.homepanel.show', data: {} }]);
    // only a message type, nothing else in it
    const odd = fakeDisplay();
    mountCorners(odd.display, 'x>send:a b');
    expect(odd.root.querySelectorAll('.shell-icon')).toHaveLength(0);
  });

  it('takes a distribution’s list, with its own picture and name', () => {
    expect(parseCorners([{ name: 'menu', slot: 'bottom-right', icon: '/logo.svg', label: 'Panel' }, { name: 'listen', slot: 'nowhere' as never }, { name: '' }])).toEqual([
      { name: 'menu', slot: 'bottom-right', icon: '/logo.svg', label: 'Panel' }, { name: 'listen' },
    ]);
    const { root, display } = fakeDisplay();
    mountCorners(display, [{ name: 'menu', icon: '/logo.svg', label: 'Panel' }], { open: () => () => {} });
    const icon = root.querySelector('.slot-top-right .shell-icon')!;
    expect(icon.getAttribute('aria-label')).toBe('Panel');
    expect(icon.querySelector('img')!.getAttribute('src')).toBe('/logo.svg');
  });

  it('lets a distribution say what a tap opens, and give the elements ids – as Emkay does', () => {
    const opened: string[] = [];
    const { root, display, pages } = fakeDisplay();
    let lang = 'en';
    const corners = mountCorners(display, [
      { name: 'activity', id: 'happened', open: () => void opened.push('my own What happened?') },
      { name: 'listen', id: 'privacy-chip', open: 'page:emkay-privacy' },
      { name: 'settings', id: 'menu-button', label: 'Settings', open: () => void opened.push('my own ⚙') },
      { name: 'help', icon: '?', open: 'page:help' },
    ], { t: (k) => `${lang}:${k}`, open: (name) => () => void opened.push(name) });
    for (const id of ['happened', 'privacy-chip', 'menu-button']) (root.querySelector(`#${id}`) as HTMLElement).click();
    (root.querySelector('[aria-label="help"]') as HTMLElement).click();
    expect(opened).toEqual(['my own What happened?', 'page:emkay-privacy', 'my own ⚙', 'page:help']);
    expect(pages).toHaveLength(0);
    // another language: the chips draw themselves again
    lang = 'da';
    corners.render();
    expect(root.querySelector('#happened')!.getAttribute('aria-label')).toBe('da:act.title');
    corners();
    expect(root.querySelector('#happened')).toBeNull();
  });

});

describe('Home Assistant’s voice (Emkay Assist)', () => {
  it('takes the words heard after the question started as that question’s', () => {
    const done: string[] = [];
    const q = new Questions((s) => done.push(`${s.text}:${s.outcome}`));
    q.push('ovos.utterance.handle', {});                                  // LVA: thinking
    q.push('ovos.utterance.handle', { utterances: ['turn on the lamp'] }); // LVA: stt_text
    q.push('ovos.utterance.speak', { utterance: 'Turned on the lamp' });   // LVA: tts_text
    q.push('ovos.utterance.handle', {});                                  // the next question
    expect(q.list).toHaveLength(2);
    expect(done).toEqual(['turn on the lamp:answered']);
  });
});

describe('the legacy bridge', () => {
  it('passes on what the chips read, and lets them ask how local only stands', async () => {
    const gui = new FakeChannel(), core = new FakeChannel();
    const bridge = new LegacyBridge(gui, core, { settleMs: 0 });
    const frames: Json[] = [];
    bridge.onMessage = (t) => frames.push(JSON.parse(t));
    await bridge.open();
    bridge.send(JSON.stringify({ type: 'hello' }));
    core.push({ type: 'ovos.intent.matched', data: { skill_id: 's' } });
    core.push({ type: 'ovos.local_only.changed', data: { enabled: true } });
    core.push({ type: 'ovos.gui-web.where', data: { hear: 'house' } });
    expect(frames.filter((f) => f.type === 'status').map((f) => f.event_name)).toEqual(['ovos.intent.matched', 'ovos.local_only.changed', 'ovos.gui-web.where']);
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'ovos.local_only.status', data: {} }));
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'mycroft.skills.shutdown', data: {} }));
    expect(core.sent.map((m) => m.type)).toEqual(['ovos.local_only.status']);
  });
});

describe('a badge somebody on the bus keeps', () => {
  it('is not there until they say so, and passes the tap on', () => {
    vi.useFakeTimers();
    const { root, display, bus, sent } = fakeDisplay();
    const off = mountCorners(display, 'badge:oven,badge:post@bottom');
    const el = root.querySelector<HTMLButtonElement>('.slot-top .gui-chip.badge')!;
    expect(el.hidden).toBe(true);
    vi.advanceTimersByTime(4100);
    expect(sent.filter((m) => m.type === 'ovos.gui-web.badge.get' && m.data.id === 'oven')).toHaveLength(2);
    bus('ovos.gui-web.badge', { id: 'oven', icon: '🔥', label: '200°', title: 'The oven is on' });
    expect(el.hidden).toBe(false);
    expect(el.textContent).toBe('🔥200°');
    expect(el.getAttribute('aria-label')).toBe('The oven is on');
    expect(root.querySelector<HTMLButtonElement>('.slot-bottom .badge')!.hidden).toBe(true);
    vi.advanceTimersByTime(10000);
    expect(sent.filter((m) => m.type === 'ovos.gui-web.badge.get' && m.data.id === 'oven')).toHaveLength(2);
    el.click();
    expect(sent.at(-1)).toEqual({ type: 'ovos.gui-web.badge.tap', data: { id: 'oven' } });
    bus('ovos.gui-web.badge', { id: 'oven' });
    expect(el.hidden).toBe(true);
    off();
    expect(root.querySelector('.badge')).toBeNull();
    vi.useRealTimers();
  });

  it('takes text as text, and only pictures as pictures', () => {
    const { root, display, bus } = fakeDisplay();
    const off = mountCorners(display, 'badge:a');
    const el = root.querySelector<HTMLButtonElement>('.badge')!;
    bus('ovos.gui-web.badge', { id: 'a', icon: 'javascript:alert(1)', label: '<b>Emma</b>', quiet: true });
    expect(el.querySelector('img, b')).toBeNull();
    expect(el.classList.contains('open')).toBe(false);
    bus('ovos.gui-web.badge', { id: 'a', icon: 'https://example.org/emma.png', label: 'Emma' });
    expect(el.querySelector('img')!.src).toBe('https://example.org/emma.png');
    off();
  });
});
