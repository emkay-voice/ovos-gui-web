/**
 * ovos-gui-web as a library, for a host page that mounts the display in its own DOM (Emkay):
 *
 *   import { mount, LegacyBridge } from './ovos-gui-web.js';   // and ovos-gui-web.css
 */
import './display.css';

export { mount } from './display';
export type { Display, DisplayOptions } from './display';
export { Gui1Client, WebSocketTransport } from './gui1/client';
export type { Transport } from './gui1/client';
export { LegacyBridge, LegacyState, SocketChannel, legacyOverNetwork, templateOf } from './gui1/legacy';
export type { Channel, LegacyOptions } from './gui1/legacy';
export { bundledFaces, loadFace } from './face/packs';
export { FORMAT as FACE_FORMAT } from './face/pack';
export type { Manifest as FaceManifest, CodePack } from './face/pack';
export { registerSkillPage, SKILL_PAGES } from './skills';
export { SpeechPage, type SpeechMode } from './speech';
export { Shell, SLOTS, type Slot, type IconOptions } from './shell';
export { PAGE_FORMAT, checkPage, renderPage, pageTemplate, pagesOverHttp, type PageDef, type PageNode } from './pages';
