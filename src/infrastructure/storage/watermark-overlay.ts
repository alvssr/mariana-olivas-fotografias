// Traços em uma grade de 4 × 6, independentes de fontes e do Fontconfig.
const GLYPHS: Readonly<Partial<Record<string, string>>> = {
  A: "M0 6 2 0 4 6 M1 4h2",
  F: "M4 0H0v6 M0 3h3",
  G: "M4 1Q0-2 0 3t4 2V3H2",
  I: "M0 0h4 M2 0v6 M0 6h4",
  L: "M0 0v6h4",
  M: "M0 6V0l2 3 2-3v6",
  N: "M0 6V0l4 6V0",
  O: "M2 0C-1 0-1 6 2 6s3-6 0-6Z",
  R: "M0 6V0h2a1.5 1.5 0 0 1 0 3H0m2 0 2 3",
  S: "M4 1Q0-1 0 1.5t2 1.5Q6 4 3 6L0 5",
  T: "M0 0h4 M2 0v6",
  V: "M0 0l2 6 2-6",
};

const WATERMARK = {
  text: "MARIANA OLIVAS FOTOGRAFIAS",
  scalePercent: 85,
  opacity: 0.18,
  rotationDeg: -8,
  rowSpacingPx: 168,
  colorHex: "#2C4A3E",
} as const;

const angle = WATERMARK.rotationDeg * Math.PI / 180;
const sine = Math.sin(angle);
const cosine = Math.cos(angle);
const lineWidth = WATERMARK.text.length * 6;
const rotatedHeight = lineWidth * Math.abs(sine) + 9 * cosine;
const glyphs = Array.from(WATERMARK.text).flatMap((letter, index) => {
  const path = GLYPHS[letter];
  return path ? [{ path, x: index * 6 - lineWidth / 2 + 3 }] : [];
});
const haloContrastThreshold = Math.sqrt(1.05 * 0.05) - 0.05;
const linearSrgb = Array.from({ length: 256 }, (_, channel) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

/** Escolhe o halo de maior contraste pela luminância sRGB média sob o glifo. */
function haloColor(pixels: Buffer, width: number, height: number, x: number, y: number, scale: number): string {
  let luminance = 0;
  for (const dy of [-2, 0, 2]) {
    const row = Math.max(0, Math.min(height - 1, Math.round(y + dy * scale)));
    for (const dx of [-2, 0, 2]) {
      const column = Math.max(0, Math.min(width - 1, Math.round(x + dx * scale)));
      const index = (row * width + column) * 3;
      luminance += 0.2126 * linearSrgb[pixels[index]!]!
        + 0.7152 * linearSrgb[pixels[index + 1]!]!
        + 0.0722 * linearSrgb[pixels[index + 2]!]!;
    }
  }
  return luminance / 9 < haloContrastThreshold ? "#fff" : "#000";
}

/** Gera o SVG diagonal sobre a prévia sRGB de três canais, com halo por glifo. */
export function watermarkOverlay(width: number, height: number, pixels: Buffer): Buffer {
  const centerX = width / 2;
  const scale = Math.min(width * WATERMARK.scalePercent / (100 * lineWidth), height / rotatedHeight);
  // O recorte central da miniatura deve incluir uma faixa da marca.
  const sideRows = Math.floor(Math.max(0, height - rotatedHeight * scale) / (2 * WATERMARK.rowSpacingPx));
  const texture = Array.from({ length: sideRows * 2 + 1 }, (_, row) => {
    const centerY = height / 2 + (row - sideRows) * WATERMARK.rowSpacingPx;
    const paths = glyphs.map(({ path, x }) => {
      const halo = haloColor(pixels, width, height, centerX + x * scale * cosine, centerY + x * scale * sine, scale);
      return `<g transform="translate(${x - 2} -3)">
        <path d="${path}" stroke="${halo}" stroke-width="2.5"/>
        <path d="${path}" stroke="${WATERMARK.colorHex}" stroke-width="0.9"/>
      </g>`;
    }).join("");
    return `<g transform="translate(${centerX} ${centerY}) rotate(${WATERMARK.rotationDeg}) scale(${scale})">${paths}</g>`;
  }).join("");

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${WATERMARK.opacity}">${texture}</g>
  </svg>`);
}
