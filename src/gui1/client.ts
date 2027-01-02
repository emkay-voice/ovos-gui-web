/**
 * A GUI-1 client over any transport: says `hello`, waits for `welcome`, then hands every frame to `onFrame`.
 * A WebSocket to an adapter (ovos-gui-plugin-visage serves ws://host:18182/gui1) is one transport; the demo
 * replays recordings through another, and an embedding page (Emkay) can bring its own.
 */
import { DEFAULT_SESSION, Frame, FrameError, helloFrame, Json, parseFrame } from './frames';

export interface Transport {
  /** Opens the link; resolves once text can be sent. */
  open(): Promise<void>;
  send(text: string): void;
  close(): void;
  onMessage: (text: string) => void;
  onClose: () => void;
}

export class WebSocketTransport implements Transport {
  private socket?: WebSocket;
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};

  constructor(readonly url: string) {}

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.url);
      this.socket = socket;
      socket.onopen = () => resolve();
      socket.onerror = () => reject(new Error(`could not open ${this.url}`));
      socket.onmessage = (e) => this.onMessage(String(e.data));
      socket.onclose = () => this.onClose();
    });
  }

  send(text: string): void {
    this.socket?.send(text);
  }

  close(): void {
    this.socket?.close();
  }
}

export const WELCOME_TIMEOUT_MS = 3000;
export const RETRY_MS = 3000;

export interface ClientOptions {
  sessionId?: string;
  onFrame: (frame: Frame) => void;
  onStatus?: (connected: boolean) => void;
  onFault?: (message: string) => void;
  /** Reconnect after a close or a missing welcome; off in tests. */
  retry?: boolean;
}

export class Gui1Client {
  private transport?: Transport;
  private welcomed = false;
  private stopped = false;
  readonly sessionId: string;

  constructor(
    private readonly makeTransport: () => Transport,
    private readonly options: ClientOptions,
  ) {
    this.sessionId = options.sessionId ?? DEFAULT_SESSION;
  }

  get connected(): boolean {
    return this.welcomed;
  }

  async connect(): Promise<boolean> {
    const transport = this.makeTransport();
    this.transport = transport;
    this.welcomed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gaveUp = false;
    const welcome = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        gaveUp = true;
        resolve(false);
      }, WELCOME_TIMEOUT_MS);
      transport.onMessage = (text) => {
        if (gaveUp && !this.welcomed) return; // a welcome after the timeout belongs to a link being dropped
        const frame = this.decode(text);
        if (!frame) return;
        if (!this.welcomed) {
          if (frame.type === 'welcome' && frame.sessionId === this.sessionId) {
            this.welcomed = true;
            resolve(true);
          } else {
            this.fault(`expected welcome for ${this.sessionId}, got ${frame.type}`);
            resolve(false);
          }
          return;
        }
        this.deliver(frame);
      };
      transport.onClose = () => {
        const was = this.welcomed;
        this.welcomed = false;
        resolve(false);
        if (was) this.options.onStatus?.(false);
        this.scheduleRetry();
      };
    });
    try {
      await transport.open();
      transport.send(JSON.stringify(helloFrame(this.sessionId)));
    } catch (err) {
      clearTimeout(timer);
      this.fault(String(err));
      this.scheduleRetry();
      return false;
    }
    const ok = await welcome;
    clearTimeout(timer);
    if (ok) {
      this.options.onStatus?.(true);
      return true;
    }
    // No welcome in time (a busy host may open late), or a wrong one: drop this link and try again.
    // Its handlers go first, so a late close or frame from it cannot touch the next link.
    this.welcomed = false;
    transport.onMessage = () => {};
    transport.onClose = () => {};
    transport.close();
    this.scheduleRetry();
    return false;
  }

  /** Sends a client -> server frame; false when not welcomed. */
  send(frame: Json): boolean {
    if (!this.welcomed || !this.transport) return false;
    this.transport.send(JSON.stringify(frame));
    return true;
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.transport?.close();
  }

  private retryTimer?: ReturnType<typeof setTimeout>;

  private scheduleRetry(): void {
    if (this.stopped || this.options.retry === false || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.connect();
    }, RETRY_MS);
  }

  private decode(text: string): Frame | undefined {
    try {
      return parseFrame(JSON.parse(text));
    } catch (err) {
      this.fault(err instanceof FrameError ? err.message : `not JSON: ${text.slice(0, 80)}`);
      return undefined;
    }
  }

  /** A frame for another session is reported and ignored; "default" is a session, not a wildcard. */
  private deliver(frame: Frame): void {
    if ('sessionId' in frame && frame.sessionId !== this.sessionId) {
      this.fault(`frame for session ${frame.sessionId} ignored`);
      return;
    }
    this.options.onFrame(frame);
  }

  private fault(message: string): void {
    this.options.onFault?.(message);
  }
}
