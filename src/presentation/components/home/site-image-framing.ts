import type { SiteImageFraming } from "@/domain/entities/site-content";

export type SiteImageSection = "hero" | "about";

export const IMAGE_FOCUS_RANGE = { min: 0, max: 100 };
export const IMAGE_ZOOM_RANGE = { min: 1, max: 3, step: 0.01 };

const DRAG_SPACE_EPSILON = 0.01;

export const CENTER_IMAGE = { focusX: 50, focusY: 50, zoom: IMAGE_ZOOM_RANGE.min };

export const DEFAULT_SITE_IMAGE_FRAMING: Record<SiteImageSection, SiteImageFraming> = {
  hero: { ...CENTER_IMAGE, fitMode: "cover" },
  about: { ...CENTER_IMAGE, fitMode: "cover" },
};

export const SITE_IMAGE_ASPECT: Record<SiteImageSection, string> = {
  // Match the Hero's full-bleed desktop frame (viewport minus header) and mobile frame.
  hero: "aspect-[tan(atan2(100vw,clamp(23rem,55svh,36rem)))] lg:aspect-[tan(atan2(calc(min(100vw,1320px)*7/12),calc(100svh_-_5rem)))]",
  about: "aspect-[4/5]",
};

/** Applies the same image fit, focus anchor and zoom in the preview and public home. */
export function siteImageStyle({ focusX, focusY, zoom, fitMode }: SiteImageFraming) {
  const focus = `${focusX}% ${focusY}%`;
  return {
    objectFit: fitMode,
    objectPosition: focus,
    transformOrigin: focus,
    transform: `scale(${zoom})`,
  };
}

/** Keeps a focus coordinate inside the percentage range of its frame. */
export function clampImageFocus(focus: number): number {
  return Math.min(IMAGE_FOCUS_RANGE.max, Math.max(IMAGE_FOCUS_RANGE.min, focus));
}

/** Converts pointer movement into clamped focus percentages for the current fit and zoom. */
export function imageFocusAfterDrag(
  framing: SiteImageFraming,
  frame: { width: number; height: number },
  image: { width: number; height: number },
  movement: { x: number; y: number },
) {
  const fit = framing.fitMode === "cover" ? Math.max : Math.min;
  const scale = fit(frame.width / image.width, frame.height / image.height) * framing.zoom;

  // Object position and transform origin anchor the same percentage of the frame.
  // The visible translation per percentage point is the space left after scaling.
  function move(focus: number, distance: number, space: number) {
    if (Math.abs(space) < DRAG_SPACE_EPSILON || distance === 0) return focus;
    return clampImageFocus(Math.round(focus + IMAGE_FOCUS_RANGE.max * distance / space));
  }

  return {
    ...framing,
    focusX: move(framing.focusX, movement.x, frame.width - image.width * scale),
    focusY: move(framing.focusY, movement.y, frame.height - image.height * scale),
  };
}
