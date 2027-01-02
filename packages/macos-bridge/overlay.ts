import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
  Display,
} from "electron";
import type { Rect, Surface } from "./geometry";

/**
 * Electron backs `type: "panel"` with an NSPanel using the non-activating style.
 * OverlayPanel.swift carries the same settings for a native surface.
 */
export function overlayOptions(bounds: Rect): BrowserWindowConstructorOptions {
  const { x, y, width, height } = bounds;
  return {
    type: "panel",
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    hasShadow: false,
    roundedCorners: false,
    focusable: false,
    movable: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Without this AppKit pushes the panel below the menu bar and ink with it.
    enableLargerThanScreen: true,
    show: false,
    // See show(): a visible panel would open at 98% size and grow.
    opacity: 0,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  };
}

type OverlayWindow = Pick<
  BrowserWindow,
  | "destroy"
  | "getBounds"
  | "getMediaSourceId"
  | "hide"
  | "isDestroyed"
  | "setAlwaysOnTop"
  | "setBounds"
  | "setIgnoreMouseEvents"
  | "setOpacity"
  | "setVisibleOnAllWorkspaces"
  | "showInactive"
>;

/** Extract the CGWindowID from Electron's `window:<id>:<n>` source identifier. */
export function windowNumber(source: string): number {
  const id = Number(/^window:(\d+):\d+$/.exec(source)?.[1]);
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new Error("Overlay has no window number");
  return id;
}

/** Drop opacity first so no closing animation leaves ink on screen. */
const conceal = (win: Pick<OverlayWindow, "hide" | "setOpacity">) => {
  win.setOpacity(0);
  win.hide();
};

/** One click-through panel per display. The host loads the ink renderer. */
export class OverlayPanels<W extends OverlayWindow> {
  #windows = new Map<number, W>();

  constructor(
    private readonly create: (options: BrowserWindowConstructorOptions) => W,
  ) {}

  /** Match the current displays. Call again on every Electron display event. */
  sync(displays: readonly Pick<Display, "id" | "bounds">[]): void {
    for (const [id, win] of this.#windows) {
      if (!win.isDestroyed() && displays.some((d) => d.id === id)) continue;
      if (!win.isDestroyed()) win.destroy();
      this.#windows.delete(id);
    }
    for (const { id, bounds } of displays) {
      const existing = this.#windows.get(id);
      if (existing) {
        const old = existing.getBounds();
        if (
          old.x !== bounds.x ||
          old.y !== bounds.y ||
          old.width !== bounds.width ||
          old.height !== bounds.height
        ) {
          // Marks were placed for the old layout.
          conceal(existing);
          existing.setBounds(bounds);
        }
        continue;
      }
      const win = this.create(overlayOptions(bounds));
      this.#windows.set(id, win);
      // Set before the first opening. Later changes do not reliably reach the
      // window server once a panel has been hidden and shown again.
      win.setIgnoreMouseEvents(true);
      win.setAlwaysOnTop(true, "floating");
      win.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
    }
  }

  get(displayId: number): W | undefined {
    const win = this.#windows.get(displayId);
    return win?.isDestroyed() ? undefined : win;
  }

  /**
   * Show without activating Supahand. Draw the new revision first. macOS scales a
   * visible window as it opens, which misplaces ink, so open it transparent.
   */
  show(displayId: number): boolean {
    const win = this.get(displayId);
    if (!win) return false;
    win.showInactive();
    win.setOpacity(1);
    return true;
  }

  /** Hide every panel now, without waiting for a renderer to repaint. */
  clear(): void {
    for (const win of this.#live()) conceal(win);
  }

  close(): void {
    for (const win of this.#live()) win.destroy();
    this.#windows.clear();
  }

  /** Window IDs that observation must refuse and capture must exclude. */
  windowIds(): number[] {
    return [...this.#live()].map((win) => windowNumber(win.getMediaSourceId()));
  }

  /** Read bounds back from the windows, in case the system adjusted them. */
  surfaces(): Surface[] {
    return [...this.#windows]
      .filter(([, win]) => !win.isDestroyed())
      .map(([displayId, win]) => ({ displayId, bounds: win.getBounds() }));
  }

  *#live(): Iterable<W> {
    for (const win of this.#windows.values()) if (!win.isDestroyed()) yield win;
  }
}
