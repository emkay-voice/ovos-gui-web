// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('Path2D', function Path2D() { return new Proxy({}, { get: () => () => {} }); });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? document.createElement('canvas') : () => ({ addColorStop() {} })) })) as never;
const { mount } = await import('../src/display');

/** A server that welcomes the client and shows one page; `status` sends it bus status frames. */
async function shown(template: string, data: Record<string, unknown>, before: Record<string, unknown>[] = []) {
  let push = (_: string) => {};
  const t = {
    onMessage: (_: string) => {},
    onClose: () => {},
    open: async () => {},
    close() {},
    send(text: string) {
      const f = JSON.parse(text);
      if (f.type === 'hello') {
        push = (m) => t.onMessage(m);
        setTimeout(() => {
          t.onMessage(JSON.stringify({ type: 'welcome', protocol: 'ovos-gui', version: 1, session_id: 'default', server: 'test' }));
          for (const f of before) t.onMessage(JSON.stringify({ session_id: 'default', ...f }));
          t.onMessage(JSON.stringify({ type: 'template', skill_id: 'a.skill', template, data, session_id: 'default', index: 0, page_count: 1 }));
        }, 0);
      }
    },
  };
  const root = document.createElement('div');
  document.body.append(root);
  mount(root, { transport: () => t as never, speech: 'always' });
  await vi.waitFor(() => expect(root.querySelector('.page-area .page')).not.toBeNull());
  const status = (event_name: string, data: Record<string, unknown> = {}) =>
    push(JSON.stringify({ type: 'status', event_name, data, session_id: 'default' }));
  return { root, status, bubble: () => root.querySelector('.ask-over .bubble')?.textContent ?? '' };
}

describe('the face’s speech bubble over a page that leaves room for it', () => {
  it('shows what is said over a framed picture', async () => {
    const { status, bubble } = await shown('SYSTEM_image', { image: 'https://x/brick.png', frame: true });
    status('ovos.utterance.speak', { utterance: 'A red 2 by 4 brick, element 300121.' });
    status('ovos.audio.output.started');
    expect(bubble()).toBe('A red 2 by 4 brick, element 300121.');
  });

  it('shows the line said just before the framed picture came up (a skill that speaks first, as Bricks)', async () => {
    const { bubble } = await shown('SYSTEM_image', { image: 'https://x/brick.png', frame: true }, [
      { type: 'status', event_name: 'ovos.utterance.speak', data: { utterance: 'A red 2 by 4 brick.' } },
      { type: 'status', event_name: 'ovos.audio.output.started', data: {} },
    ]);
    expect(bubble()).toBe('A red 2 by 4 brick.');
  });

  it('not a line from long ago', async () => {
    const { bubble } = await shown('SYSTEM_image', { image: 'https://x/brick.png', frame: true }, [
      { type: 'status', event_name: 'ovos.utterance.speak', data: { utterance: 'Something else.' } },
      { type: 'status', event_name: 'ovos.audio.output.started', data: {} },
      { type: 'status', event_name: 'ovos.audio.output.ended', data: {} },
      { type: 'status', event_name: 'recognizer_loop:record_begin', data: {} },
    ]);
    expect(bubble()).toBe('');
  });

  it('says nothing over a picture that fills the page – only questions', async () => {
    const { status, bubble } = await shown('SYSTEM_image', { image: 'https://x/photo.png' });
    status('ovos.utterance.speak', { utterance: 'A photo.' });
    status('ovos.audio.output.started');
    expect(bubble()).toBe('');
    status('ovos.utterance.speak', { utterance: 'Do you like it?', expect_response: true });
    status('ovos.audio.output.started');
    expect(bubble()).toBe('Do you like it?');
  });

  it('asks the question of pictures to choose from in the bubble, and keeps it when it is said aloud', async () => {
    const { root, status, bubble } = await shown('SYSTEM_select', { prompt: 'Which one is it?', items: [
      { label: '1. Brick', value: '0', image: 'https://x/1.png' }, { label: '2. Plate', value: '1', image: 'https://x/2.png' }] });
    expect(root.querySelectorAll('.page.pictures .card').length).toBe(2);
    expect(bubble()).toBe('Which one is it?');
    status('ovos.utterance.speak', { utterance: 'Which one is it?', expect_response: true });
    expect(bubble()).toBe('Which one is it?');
  });
});
