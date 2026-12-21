/**
 * The GUI-1 adapter wire protocol, version 1 (gui1-upstream WIRE.md; ovos-gui-visage lib/protocol/gui1_frames.dart):
 * the `hello` a client sends, the typed frames the adapter answers with, and the client -> server frames.
 * Pure: `parseFrame` turns one decoded text frame into a typed frame or throws `FrameError`.
 */

export const PROTOCOL = 'ovos-gui-1';
export const VERSION = 1;
export const PORT = 18182;
export const PATH = '/gui1';
export const DEFAULT_SESSION = 'default';
export const CLIENT_NAME = 'ovos-gui-web/0.2.0a74';

export type Json = Record<string, unknown>;

/** The active entry's place in the namespace's `page_names`: both or neither. */
export interface Entry {
  index: number;
  count: number;
}

export type Frame =
  | { type: 'welcome'; protocol: string; version: number; sessionId: string; server: string }
  | { type: 'error'; reason: string }
  | { type: 'template'; skillId: string; template: string; data: Json; sessionId: string; entry?: Entry }
  | { type: 'session_update'; skillId: string; data: Json; sessionId: string }
  | { type: 'activated'; skillId: string; sessionId: string }
  | { type: 'deactivated'; skillId: string; sessionId: string }
  | { type: 'idle'; sessionId: string }
  | { type: 'status'; eventName: string; data: Json; sessionId: string }
  | { type: 'snapshot'; sessionId: string; stack: StackEntry[]; ambient: Record<string, Json> };

export interface StackEntry {
  skillId: string;
  /** Null while the namespace has data but no template yet. */
  template: string | null;
  data: Json;
  entry?: Entry;
}

export class FrameError extends Error {
  constructor(
    readonly frame: unknown,
    cause: string,
  ) {
    super(`malformed GUI-1 frame: ${cause}`);
  }
}

export const helloFrame = (sessionId = DEFAULT_SESSION, client = CLIENT_NAME): Json => ({
  type: 'hello',
  protocol: PROTOCOL,
  version: VERSION,
  session_id: sessionId,
  client,
});

/** The adapter emits it as the bus Message `gui.interaction`, with this client's session in the context. */
export const interactionFrame = (namespace: string, event: string, data: Json = {}): Json => ({
  type: 'interaction',
  namespace,
  event,
  data,
});

/** The adapter emits it as `gui.page.focus`. */
export const focusFrame = (namespace: string, pageNumber: number): Json => ({
  type: 'focus',
  namespace,
  page_number: pageNumber,
});

function str(f: Json, key: string): string {
  const v = f[key];
  if (typeof v !== 'string') throw new FrameError(f, `${key} must be a string`);
  return v;
}

function int(f: Json, key: string): number {
  const v = f[key];
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new FrameError(f, `${key} must be an integer`);
  return v;
}

function obj(f: Json, key: string): Json {
  const v = f[key];
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new FrameError(f, `${key} must be an object`);
  return v as Json;
}

function entryOf(f: Json): Entry | undefined {
  const index = f.index,
    count = f.page_count;
  if (index === undefined && count === undefined) return undefined;
  if (
    typeof index !== 'number' ||
    typeof count !== 'number' ||
    !Number.isInteger(index) ||
    !Number.isInteger(count) ||
    index < 0 ||
    index >= count
  ) {
    throw new FrameError(f, `index ${index} and page_count ${count} must come together, with 0 <= index < page_count`);
  }
  return { index, count };
}

function stackEntry(e: unknown): StackEntry {
  if (e === null || typeof e !== 'object') throw new FrameError(e, 'stack entries must be objects');
  const f = e as Json;
  const template = f.template;
  if (template !== null && template !== undefined && typeof template !== 'string') {
    throw new FrameError(f, 'template must be a string or null');
  }
  return { skillId: str(f, 'skill_id'), template: (template as string | undefined) ?? null, data: obj(f, 'data'), entry: entryOf(f) };
}

/** One server frame; a frame of an unknown type or with a missing or mistyped field throws `FrameError`. */
export function parseFrame(raw: unknown): Frame {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new FrameError(raw, 'not an object');
  const f = raw as Json;
  switch (f.type) {
    case 'welcome':
      return { type: 'welcome', protocol: str(f, 'protocol'), version: int(f, 'version'), sessionId: str(f, 'session_id'), server: str(f, 'server') };
    case 'error':
      return { type: 'error', reason: str(f, 'reason') };
    case 'template':
      return {
        type: 'template',
        skillId: str(f, 'skill_id'),
        template: str(f, 'template'),
        data: obj(f, 'data'),
        sessionId: str(f, 'session_id'),
        entry: entryOf(f),
      };
    case 'session_update':
      return { type: 'session_update', skillId: str(f, 'skill_id'), data: obj(f, 'data'), sessionId: str(f, 'session_id') };
    case 'activated':
    case 'deactivated':
      return { type: f.type, skillId: str(f, 'skill_id'), sessionId: str(f, 'session_id') };
    case 'idle':
      return { type: 'idle', sessionId: str(f, 'session_id') };
    case 'status':
      return { type: 'status', eventName: str(f, 'event_name'), data: obj(f, 'data'), sessionId: str(f, 'session_id') };
    case 'snapshot': {
      const stack = f.stack;
      if (!Array.isArray(stack)) throw new FrameError(f, 'stack must be a list');
      const ambient = f.ambient === undefined ? {} : obj(f, 'ambient');
      return {
        type: 'snapshot',
        sessionId: str(f, 'session_id'),
        stack: stack.map(stackEntry),
        ambient: Object.fromEntries(Object.entries(ambient).map(([k]) => [k, obj(ambient, k)])),
      };
    }
    default:
      throw new FrameError(f, `unknown frame type ${String(f.type)}`);
  }
}
