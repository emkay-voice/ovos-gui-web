/**
 * ovos-gui-web as a library, for a host page that mounts the display in its own DOM (Emkay):
 *
 *   import { mount, LegacyBridge } from './ovos-gui-web.js';   // and ovos-gui-web.css
 */
import './display.css';
import './panel/panel.css';

export { mount } from './display';
export type { Branding, Display, DisplayOptions } from './display';
export { Gui1Client, WebSocketTransport } from './gui1/client';
export type { Transport } from './gui1/client';
export { LegacyBridge, LegacyState, SocketChannel, legacyOverNetwork, templateOf } from './gui1/legacy';
export type { Channel, LegacyOptions } from './gui1/legacy';
export { bundledFaces, loadFace } from './face/packs';
// the face on its own, for a preview beside a face being made (Emkay Blocks, Emkay Code): a canvas, a pack, a mode
export { FaceController, FaceView } from './face/face';
export { buildFace, mergeSpec, available as faceParts, COLOURWAYS, type FaceSpec } from './face/spec';
export { resolve as resolveFace } from './face/pack';
export { FORMAT as FACE_FORMAT } from './face/pack';
export type { Manifest as FaceManifest, CodePack } from './face/pack';
export { registerSkillPage, SKILL_PAGES } from './skills';
export { setMapTiles } from './templates';
export { SpeechPage, type SpeechMode } from './speech';
export { Shell, SLOTS, type Slot, type IconOptions } from './shell';
export { PAGE_FORMAT, checkPage, renderPage, pageTemplate, pagesOverHttp, type PageDef, type PageNode } from './pages';
// the control panel's described pages (controlpanel.json) and its menu, drawn in the screen's look (#7)
export { httpPanel, PanelError, type PanelClient, type PanelNav, type PanelNavPage, type PanelNavGroup, type PanelPage, type PanelBlock, type PanelGuide, type PanelInstaller, type PanelJob, type PanelInstallCheck } from './panel/client';
export { installPackage, type InstallInfo, type InstallTarget, type InstallWords, type InstallOptions } from './panel/install';
export { drawPanelPage, labelKey, COMMON as PANEL_WORDS, type DrawnPage, type DrawOptions } from './panel/draw';
export { drawPanelMenu, drawPinnedMenu, menuOf, openPanelPage, pinnedOf, type MenuOptions, type PinnedOptions, type TileLook } from './panel/menu';

import { FaceController as _FaceController, FaceView as _FaceView } from './face/face';
import { loadFace as _loadFace } from './face/packs';

/**
 * Just the face on a canvas of the host's own, with no GUI-1 connection: for a host's start screen, say, before
 * OVOS is up. `express` takes the face's expressions (`waiting` spins the highlight round the eyes).
 */
export async function faceOnly(canvas: HTMLCanvasElement, face = 'emkay'): Promise<{ express: (name: string, seconds?: number) => string | false; controller: _FaceController }> {
  const controller = new _FaceController();
  new _FaceView(canvas, controller, await _loadFace(face));
  return { express: (name, seconds) => controller.express(name, seconds), controller };
}
// the settings shell (#8): ⚙, the panel's menu and its pages on the screen, the same for every host
export { mountPages, type PageHost, type Pages, type PagesOptions } from './panel/pagehost';
export { applyBrand } from './display';
export { createSettings, type Settings, type SettingsOptions, type SettingsLock, type SettingsTile, type SettingsWords, type CodeWords, type PagePart, type CornerSpec } from './panel/settings';
// the corner chips (#13): listening and "What happened?", fed from the bus; a host's own chips by name
export { mountCorners, registerCorner, parseCorners, cornerNames, type Corner, type CornerContext, type CornerHost, type CornerItem, type CornerMaker, type Corners, type MountCornersOptions } from './corners';
export { createListenChip, wherePage, partOf, partLabel, whereOf, iconOf, isHomeHost, LISTEN_ICONS, type ListenChip, type ListenOptions, type Part, type Kind, type Where } from './corners/listen';
export { createHappenedChip, happenedPage, summarize, skillName, byLine, Questions, type HappenedChip, type HappenedOptions, type Summary, type Outcome, type Answerer, type Question } from './corners/happened';
export { chipWords, chipLang, type Words } from './corners/words';
export { CHIP_WORDS } from './corners/words-table';
export { specName } from './status';
