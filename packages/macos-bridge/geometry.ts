/**
 * Desktop points share one space across Electron, Accessibility and
 * ScreenCaptureKit: origin at the top left of the primary display, y down.
 * Displays above or left of the primary have negative origins.
 */
export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export type Surface = { displayId: number; bounds: Rect };

/** One observation and everything needed to map it back to the desktop. */
export type Frame = {
  epoch: number;
  revision: number;
  displayId: number;
  windowId: number;
  /** Desktop points covered by the image. */
  crop: Rect;
  scale: number;
  /** ScreenCaptureKit returns upright pixels, even for a rotated display. */
  rotation: 0;
  pixelWidth: number;
  pixelHeight: number;
  timestamp: number;
};

export const isRect = (value: unknown): value is Rect => {
  if (typeof value !== "object" || value === null) return false;
  const { x, y, width, height } = value as Rect;
  return (
    [x, y, width, height].every(
      (n) => Number.isFinite(n) && Math.abs(n) <= 1_000_000,
    ) &&
    width > 0 &&
    height > 0
  );
};

/** Map normalised 0..1 image geometry to the desktop. Null when out of range. */
export function normalisedToDesktop(
  frame: Pick<Frame, "crop">,
  { x, y }: Point,
): Point | null {
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
  const { crop } = frame;
  return { x: crop.x + x * crop.width, y: crop.y + y * crop.height };
}

/** Map capture pixels to the desktop. Null when outside the image. */
export function pixelToDesktop(
  frame: Pick<Frame, "crop" | "pixelWidth" | "pixelHeight">,
  { x, y }: Point,
): Point | null {
  return normalisedToDesktop(frame, {
    x: x / frame.pixelWidth,
    y: y / frame.pixelHeight,
  });
}

const overlap = (a: Rect, b: Rect): Rect | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

/**
 * Place a desktop rectangle on the overlay covering most of it, in that
 * overlay's own points. CSS pixels equal points, so scale never applies here.
 * Null means no overlay covers it. Do not guess a position.
 */
export function placeOnOverlay(
  rect: Rect,
  surfaces: readonly Surface[],
): { displayId: number; rect: Rect } | null {
  let best: { surface: Surface; rect: Rect } | null = null;
  for (const surface of surfaces) {
    const part = overlap(rect, surface.bounds);
    if (
      part &&
      (!best || part.width * part.height > best.rect.width * best.rect.height)
    )
      best = { surface, rect: part };
  }
  if (!best) return null;
  const { bounds, displayId } = best.surface;
  return {
    displayId,
    rect: {
      ...best.rect,
      x: best.rect.x - bounds.x,
      y: best.rect.y - bounds.y,
    },
  };
}
