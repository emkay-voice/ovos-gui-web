/**
 * The display state GUI-1 frames build (as ovos-gui-visage lib/state/gui1_apply.dart): a stack of namespaces, the
 * active one first, each with exactly one template and the full data the adapter last sent (never merged), plus the
 * last payload of each `gui.ambient.*` topic. Pure: `apply` changes the state and returns nothing else.
 */
import type { Entry, Frame, Json } from './gui1/frames';

export const IDLE_TEMPLATE = 'SYSTEM_idle';

export interface Namespace {
  skillId: string;
  template: string | null;
  data: Json;
  entry?: Entry;
}

export class GuiState {
  /** Active namespace first. */
  stack: Namespace[] = [];
  ambient: Record<string, Json> = {};

  /** The namespace on screen: the first with a template; `SYSTEM_idle` names none, so the one beneath shows. */
  get current(): Namespace | undefined {
    return this.stack.find((ns) => ns.template !== null);
  }

  apply(frame: Frame): void {
    switch (frame.type) {
      case 'template': {
        const ns = this.namespace(frame.skillId);
        ns.data = frame.data;
        ns.template = frame.template === IDLE_TEMPLATE ? null : frame.template;
        ns.entry = frame.entry;
        this.activate(frame.skillId);
        break;
      }
      case 'session_update':
        this.namespace(frame.skillId).data = frame.data;
        break;
      case 'activated':
        this.namespace(frame.skillId);
        this.activate(frame.skillId);
        break;
      case 'deactivated':
        this.stack = this.stack.filter((ns) => ns.skillId !== frame.skillId);
        break;
      case 'idle':
        this.stack = [];
        break;
      case 'snapshot':
        this.stack = frame.stack.map((e) => ({
          skillId: e.skillId,
          template: e.template === IDLE_TEMPLATE ? null : e.template,
          data: e.data,
          entry: e.entry,
        }));
        for (const [topic, data] of Object.entries(frame.ambient)) {
          if (topic.startsWith('gui.ambient.')) this.ambient[topic] = data;
        }
        break;
      case 'status':
        if (frame.eventName.startsWith('gui.ambient.')) this.ambient[frame.eventName] = frame.data;
        break;
      case 'welcome':
      case 'error':
        break;
    }
  }

  private namespace(skillId: string): Namespace {
    let ns = this.stack.find((n) => n.skillId === skillId);
    if (!ns) {
      ns = { skillId, template: null, data: {} };
      this.stack.push(ns);
    }
    return ns;
  }

  private activate(skillId: string): void {
    const i = this.stack.findIndex((n) => n.skillId === skillId);
    const [ns] = this.stack.splice(i, 1);
    this.stack.unshift(ns);
  }
}
