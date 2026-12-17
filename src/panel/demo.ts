/**
 * ?panel=demo – the panel's menu and two of its described pages (the system plugin's, the jam band's) drawn on the
 * screen, with a panel made up here: it answers from a table, as the real one would after asking the skill.
 */
import { COMMON } from './draw';
import { type PanelClient, type PanelNav, type PanelPage, type PanelBlock } from './client';
import { menuOf, openPanelPage } from './menu';

type Raw = { id: string; title: string; blocks: PanelBlock[] };

/** The refs the panel gives a checked page: b0, b1 …, and b1.a0 … for its actions. */
function refs(page: Raw): Raw {
  page.blocks.forEach((b, i) => {
    b.ref = `b${i}`;
    (b.actions ?? []).forEach((a: { ref?: string }, j: number) => (a.ref = `b${i}.a${j}`));
    if (b.action) b.action.ref = `b${i}.a0`;
  });
  return page;
}

const ANSWERS: Record<string, unknown> = {
  'system.ssh.status': { enabled: false },
  'ovos.jamband.jams.list': {
    playing: 'Sunday blues',
    jams: [
      { id: 'm1', name: 'Sunday blues', style: 'blues', key: 'E', tempo: 92, bars: 24, saved: 1765900000, bundled: false },
      { id: 'm2', name: 'Kitchen tango', style: 'tango', key: 'Am', tempo: 120, bars: 32, saved: 1765990000, bundled: false },
      { id: 's1', name: "Emkay's swing", style: 'swing', key: 'F', bundled: true },
      { id: 's2', name: 'Funky Mozart', style: 'funk', key: 'C', bundled: true },
    ],
  },
};

export async function runPanelDemo(root: HTMLElement, lang = 'en'): Promise<void> {
  const base = 'demo/panel/';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const load = (f: string): Promise<any> => fetch(base + f).then((r) => (r.ok ? r.json() : {}));
  const short = lang.split('-')[0];
  const [system, jamband, sysStr, jamStr] = await Promise.all([
    load('system.json'),
    load('jamband.json'),
    load(`system.${short === 'da' ? 'da' : 'en'}.json`),
    load(`jamband.${short === 'da' ? 'da' : 'en'}.json`),
  ]);
  const [sysEn, jamEn] = await Promise.all([load('system.en.json'), load('jamband.en.json')]);
  const pages: Record<string, { page: Raw; strings: Record<string, string>; en: Record<string, string> }> = {
    system: { page: refs(system), strings: sysStr, en: sysEn },
    jamband: { page: refs(jamband), strings: jamStr, en: jamEn },
  };
  const panelWords: Record<string, string> =
    short === 'da'
      ? { 'nav.group.music': 'Musik', 'nav.group.device': 'Enheden', 'nav.pinned': 'Fastgjort', 'nav.advanced': 'Avanceret', 'common.play': 'Spil', 'common.delete': 'Slet', 'common.stop': 'Stop', 'common.rename': 'Gem navn', 'common.done': 'Gjort.', 'common.cancel': 'Annuller', 'common.yes': 'Ja', 'common.sure': 'Er du sikker?' }
      : {};
  const nav: PanelNav = {
    groups: [
      { id: 'music', key: 'nav.group.music', label: 'Music', level: 'everyday' },
      { id: 'device', key: 'nav.group.device', label: 'Device', level: 'advanced' },
    ],
    pages: [
      { id: 'jamband', path: '/jamband', key: 'jamband.title', label: 'Jam band', group: 'music', icon: 'demo/panel/jamband.svg' },
      { id: 'system', path: '/system', key: 'system.title', label: 'System', group: 'device', icon: 'demo/panel/system.svg' },
    ],
    pinned: [],
  };
  const find = (id: string, ref: string) => pages[id].page.blocks.find((b) => b.ref === ref);
  const client: PanelClient = {
    url: (p) => p,
    page: async (id) => ({ page: { ...pages[id].page, en: pages[id].en }, strings: pages[id].strings }) as unknown as PanelPage,
    post: async (id, path, body) => {
      await new Promise((r) => setTimeout(r, 150));
      const b = body as { ref?: string };
      if (path === '/query') return ANSWERS[find(id, b.ref ?? '')?.query ?? ''] ?? {};
      return {};
    },
    get: async () => ({ values: {} }),
    upload: async () => ({}),
    download: async () => ({ blob: new Blob(['MThd']), name: 'jam.mid' }),
    nav: async () => nav,
    strings: async () => ({ ...COMMON, ...panelWords, ...pages.jamband.strings, ...pages.system.strings }),
  };
  const strings = await client.strings(lang);
  const side = document.createElement('div');
  side.className = 'panel-demo-menu';
  const main = document.createElement('div');
  main.className = 'panel-demo-page';
  root.append(side, main);
  const open = async (id: string) => {
    const drawn = await openPanelPage(client, id, { lang });
    main.replaceChildren(drawn ? drawn.el : document.createTextNode('not described'));
  };
  side.append(menuOf(client, nav, strings, { lang, title: short === 'da' ? 'Indstillinger' : 'Settings', onOpen: (p) => void open(p.id) }));
  const first = new URLSearchParams(location.search).get('page') ?? 'jamband';
  await open(first);
}
