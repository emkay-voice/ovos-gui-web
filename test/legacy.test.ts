import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Channel, LegacyBridge, LegacyState, templateOf } from '../src/gui1/legacy';
import { parseFrame, Json } from '../src/gui1/frames';
import { GuiState } from '../src/state';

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

const recording = readFileSync('test/fixtures/legacy_templates_show_all.jsonl', 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));

async function bridged(sends?: string[]) {
  const gui = new FakeChannel(),
    core = new FakeChannel();
  const bridge = new LegacyBridge(gui, core, { settleMs: 0, sends });
  const frames: Json[] = [];
  bridge.onMessage = (t) => frames.push(JSON.parse(t));
  await bridge.open();
  bridge.send(JSON.stringify({ type: 'hello' }));
  return { gui, core, bridge, frames };
}

describe('legacy names', () => {
  it('maps legacy page names to GUI-1 templates and keeps skill pages', () => {
    expect(templateOf('SYSTEM_TextFrame')).toBe('SYSTEM_text');
    expect(templateOf('/x/qt5/Weather.qml')).toBe('Weather');
    expect(templateOf('SYSTEM_InputBox')).toBe('SYSTEM_input');
    expect(templateOf('idle')).toBe('idle');
  });
});

describe('LegacyBridge', () => {
  it('turns visage’s recording of every legacy template into GUI-1 frames a client can apply', async () => {
    const { gui, frames } = await bridged();
    const state = new GuiState();
    const shown: string[] = [];
    for (const m of recording) {
      gui.push(m);
      for (const f of frames.splice(0)) {
        const frame = parseFrame(f);
        state.apply(frame);
        if (frame.type === 'template') shown.push(frame.template);
      }
    }
    expect(shown).toEqual(
      expect.arrayContaining(['idle', 'SYSTEM_text', 'SYSTEM_loading', 'SYSTEM_status', 'SYSTEM_image', 'SYSTEM_animated_image', 'SYSTEM_html', 'SYSTEM_url', 'SYSTEM_input']),
    );
    // As visage's expected state for this recording: only the homescreen's own page is left, which this client
    // declines, so the face shows.
    expect(state.stack.map((n) => [n.skillId, n.template])).toEqual([['ovos-skill-homescreen.openvoiceos', 'idle']]);
  });

  it('sends the full namespace data with a template, then updates as session_update', async () => {
    const { gui, frames } = await bridged();
    gui.push({ type: 'mycroft.session.list.insert', namespace: 'mycroft.system.active_skills', position: 0, data: [{ skill_id: 's' }] });
    gui.push({ type: 'mycroft.session.set', namespace: 's', data: { text: 'one', title: 'T' } });
    gui.push({ type: 'mycroft.gui.list.insert', namespace: 's', position: 0, data: [{ page: 'SYSTEM_TextFrame' }] });
    gui.push({ type: 'mycroft.session.set', namespace: 's', data: { text: 'two' } });
    const types = frames.map((f) => f.type);
    expect(types).toEqual(['welcome', 'snapshot', 'template', 'activated', 'session_update']);
    expect(frames[2]).toMatchObject({ template: 'SYSTEM_text', data: { text: 'one', title: 'T' }, index: 0, page_count: 1 });
    expect(frames[4]).toMatchObject({ data: { text: 'two', title: 'T' } });
  });

  it('says on the core bus only what the distribution’s buttons name (sends), besides the screen’s own answers', async () => {
    const { core, bridge } = await bridged(['ovos.homepanel.show']);
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'ovos.homepanel.show', data: {} }));
    bridge.send(JSON.stringify({ type: 'bus', msg_type: 'ovos.skills.shutdown', data: {} }));
    expect(core.sent.map((m) => m.type)).toEqual(['ovos.homepanel.show']);
    const bare = await bridged();
    bare.bridge.send(JSON.stringify({ type: 'bus', msg_type: 'ovos.homepanel.show', data: {} }));
    expect(bare.core.sent).toHaveLength(0);
  });

  it('forwards the status topics the face follows from the core bus', async () => {
    const { core, frames } = await bridged();
    core.push({ type: 'recognizer_loop:record_begin', data: {} });
    core.push({ type: 'some.other.message', data: {} });
    core.push({ type: 'gui.ambient.weather', data: { condition: 'sun' } });
    expect(frames.filter((f) => f.type === 'status').map((f) => f.event_name)).toEqual(['recognizer_loop:record_begin', 'gui.ambient.weather']);
  });

  it('answers interactions and focus in mycroft-gui’s event shape', async () => {
    const { gui, bridge } = await bridged();
    bridge.send(JSON.stringify({ type: 'interaction', namespace: 's', event: 'confirm', data: { answer: true } }));
    bridge.send(JSON.stringify({ type: 'focus', namespace: 's', page_number: 1 }));
    expect(gui.sent).toEqual([
      { type: 'mycroft.events.triggered', namespace: 's', event_name: 'confirm', parameters: { answer: true } },
      { type: 'mycroft.events.triggered', namespace: 's', event_name: 'page_gained_focus', parameters: { number: 1, skillId: 's' } },
    ]);
  });

  it('turns to another of a namespace\'s pages when the client asks (the pager)', async () => {
    const { gui, bridge, frames } = await bridged();
    gui.push({ type: 'mycroft.session.list.insert', namespace: 'mycroft.system.active_skills', position: 0, data: [{ skill_id: 's' }] });
    gui.push({ type: 'mycroft.gui.list.insert', namespace: 's', position: 0, data: [{ url: 'One.qml' }, { url: 'Two.qml' }] });
    const last = () => frames.filter((f) => f.type === 'template').pop()!;
    expect([last().template, last().index, last().page_count]).toEqual(['One', 0, 2]);
    bridge.send(JSON.stringify({ type: 'focus', namespace: 's', page_number: 1 }));
    expect([last().template, last().index]).toEqual(['Two', 1]);
    const n = frames.length;
    bridge.send(JSON.stringify({ type: 'focus', namespace: 's', page_number: 1 }));
    bridge.send(JSON.stringify({ type: 'focus', namespace: 's', page_number: 5 }));
    expect(frames.length).toBe(n);
  });

  it('starts from nothing when it asks ovos-gui to replay its state', async () => {
    const gui = new FakeChannel();
    const bridge = new LegacyBridge(gui, null, { settleMs: 0, hello: { type: 'mycroft.gui.connected', gui_id: 'x' } });
    await bridge.open();
    gui.push({ type: 'mycroft.session.list.insert', namespace: 'mycroft.system.active_skills', position: 0, data: [{ skill_id: 'old' }] });
    bridge.send(JSON.stringify({ type: 'hello' }));
    expect(bridge.state.active).toEqual([]);
    expect(gui.sent[0]).toEqual({ type: 'mycroft.gui.connected', gui_id: 'x' });
  });

  it('LegacyState drops a removed namespace’s pages, as ovos-gui does not say so', () => {
    const s = new LegacyState();
    s.apply({ type: 'mycroft.session.list.insert', namespace: 'mycroft.system.active_skills', position: 0, data: [{ skill_id: 'a' }] });
    s.apply({ type: 'mycroft.gui.list.insert', namespace: 'a', position: 0, data: [{ page: 'SYSTEM_TextFrame' }] });
    s.apply({ type: 'mycroft.session.list.remove', namespace: 'mycroft.system.active_skills', position: 0, items_number: 1 });
    expect(s.shown()).toEqual([]);
  });

  it('gathers a page and the data that follows it into one template frame', async () => {
    const gui = new FakeChannel();
    const bridge = new LegacyBridge(gui, null, { settleMs: 20 });
    const frames: Json[] = [];
    bridge.onMessage = (t) => frames.push(JSON.parse(t));
    await bridge.open();
    bridge.send(JSON.stringify({ type: 'hello' }));
    gui.push({ type: 'mycroft.session.list.insert', namespace: 'mycroft.system.active_skills', position: 0, data: [{ skill_id: 's' }] });
    gui.push({ type: 'mycroft.gui.list.insert', namespace: 's', position: 0, data: [{ page: 'SYSTEM_TextFrame' }] });
    gui.push({ type: 'mycroft.session.set', namespace: 's', data: { text: 'late' } });
    await new Promise((r) => setTimeout(r, 40));
    expect(frames.map((f) => f.type)).toEqual(['welcome', 'snapshot', 'template', 'activated']);
    expect(frames[2].data).toEqual({ text: 'late' });
  });
});
