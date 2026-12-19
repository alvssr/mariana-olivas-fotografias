import type { HeroImageFraming } from "@/domain/entities/site-content";

export const DEFAULT_HERO_FRAMING: HeroImageFraming = {
  focusX: 50,
  focusY: 50,
  zoom: 1,
  fitMode: "contain",
};

export function heroImageStyle({
  focusX,
  focusY,
  zoom,
  fitMode,
}: HeroImageFraming = DEFAULT_HERO_FRAMING) {
  const focus = focusX + "% " + focusY + "%";
  return {
    objectFit: fitMode,
    objectPosition: focus,
    transformOrigin: focus,
    transform: "scale(" + zoom + ")",
  };
}
