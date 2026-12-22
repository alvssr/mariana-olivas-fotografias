import { expect, it } from "vitest";
import { DEFAULT_SITE_IMAGE_FRAMING, imageFocusAfterDrag, siteImageStyle } from "@/presentation/components/home/site-image-framing";

it("limita o foco aos extremos e preserva o eixo sem espaço para deslocamento", () => {
  const framing = DEFAULT_SITE_IMAGE_FRAMING.about;
  const frame = { width: 300, height: 240 };
  const image = { width: 300, height: 480 };

  expect(imageFocusAfterDrag(framing, frame, image, { x: 100, y: -150 }))
    .toEqual({ ...framing, focusY: 100 });
  expect(imageFocusAfterDrag(framing, frame, image, { x: -100, y: 150 }))
    .toEqual({ ...framing, focusY: 0 });
});

it("acompanha o arraste em direção às margens no modo ajustar à área", () => {
  const framing = { ...DEFAULT_SITE_IMAGE_FRAMING.hero, fitMode: "contain" as const };
  expect(imageFocusAfterDrag(
    framing,
    { width: 300, height: 300 },
    { width: 600, height: 300 },
    { x: 0, y: 15 },
  )).toEqual({ ...framing, focusY: 60 });
});

it("usa o mesmo ponto focal para posicionar e ampliar a imagem", () => {
  expect(siteImageStyle({ focusX: 28, focusY: 73, zoom: 2.4, fitMode: "contain" })).toEqual({
    objectFit: "contain",
    objectPosition: "28% 73%",
    transformOrigin: "28% 73%",
    transform: "scale(2.4)",
  });
});
