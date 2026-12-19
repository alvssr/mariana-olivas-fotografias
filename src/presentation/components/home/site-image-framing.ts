import type { SiteImageFraming } from "@/domain/entities/site-content";

export type SiteImageSection = "hero" | "about";

export const CENTER_IMAGE = { focusX: 50, focusY: 50, zoom: 1 };

export const DEFAULT_SITE_IMAGE_FRAMING: Record<SiteImageSection, SiteImageFraming> = {
  hero: { ...CENTER_IMAGE, fitMode: "contain" },
  about: { ...CENTER_IMAGE, fitMode: "cover" },
};

export const SITE_IMAGE_ASPECT: Record<SiteImageSection, string> = {
  // Match the Hero's seven-column desktop frame and full-width mobile frame.
  hero: "aspect-[tan(atan2(100vw,clamp(23rem,55svh,36rem)))] lg:aspect-[tan(atan2(calc(min(100vw,1320px)*7/12),clamp(38rem,80svh,54rem)))]",
  about: "aspect-[4/5]",
};

export function siteImageStyle({ focusX, focusY, zoom, fitMode }: SiteImageFraming) {
  const focus = `${focusX}% ${focusY}%`;
  return {
    objectFit: fitMode,
    objectPosition: focus,
    transformOrigin: focus,
    transform: `scale(${zoom})`,
  };
}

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
    if (Math.abs(space) < 0.01 || distance === 0) return focus;
    return Math.min(100, Math.max(0, Math.round(focus + 100 * distance / space)));
  }

  return {
    ...framing,
    focusX: move(framing.focusX, movement.x, frame.width - image.width * scale),
    focusY: move(framing.focusY, movement.y, frame.height - image.height * scale),
  };
}
