// Traços em uma grade de 4 × 6, independentes de fontes e do Fontconfig.
const GLYPHS: Readonly<Record<string, string>> = {
  A: "M0 6 2 0 4 6 M1 4h2", B: "M0 6V0h2q4 1 0 3H0m2 0q4 1.5 0 3H0",
  C: "M4 1Q0-2 0 3t4 2", D: "M0 6V0q4 0 4 3T0 6", E: "M4 0H0v6h4 M0 3h3",
  F: "M4 0H0v6 M0 3h3", G: "M4 1Q0-2 0 3t4 2V3H2", H: "M0 0v6 M4 0v6 M0 3h4",
  I: "M0 0h4 M2 0v6 M0 6h4", J: "M4 0v4q0 4-4 1", K: "M0 0v6 M4 0 0 3l4 3",
  L: "M0 0v6h4", M: "M0 6V0l2 3 2-3v6", N: "M0 6V0l4 6V0",
  O: "M2 0C-1 0-1 6 2 6s3-6 0-6Z", P: "M0 6V0h2a1.5 1.5 0 0 1 0 3H0",
  Q: "M2 0C-1 0-1 6 2 6s3-6 0-6Z M2 4l2 2", R: "M0 6V0h2a1.5 1.5 0 0 1 0 3H0m2 0 2 3",
  S: "M4 1Q0-1 0 1.5t2 1.5Q6 4 3 6L0 5", T: "M0 0h4 M2 0v6",
  U: "M0 0v4a2 2 0 0 0 4 0V0", V: "M0 0l2 6 2-6", W: "M0 0l.7 6L2 3l1.3 3L4 0",
  X: "M0 0l4 6 M4 0 0 6", Y: "M0 0l2 3 2-3 M2 3v3", Z: "M0 0h4L0 6h4",
  "0": "M2 0C-1 0-1 6 2 6s3-6 0-6Z M1 4l2-2", "1": "M1 1l1-1v6 M0 6h4",
  "2": "M0 1Q2-1 4 1T0 6h4", "3": "M0 0h4L2 3q4 0 1 3H0", "4": "M3 6V0L0 4h4",
  "5": "M4 0H0v3q4-2 4 1.5T0 5", "6": "M3 0Q0 0 0 4a2 2 0 1 0 2-2H0",
  "7": "M0 0h4L1 6", "8": "M2 3C-3 0 7-1 3 2L2 3C-4 7 8 7 3 4Z",
  "9": "M1 6q3 0 3-4A2 2 0 1 0 2 4h2",
  " ": "", "-": "M0 3h4", "_": "M0 6h4", ".": "M2 6h.1", "/": "M0 6l4-6",
  "&": "M4 6 1 2Q0 0 2 0t0 3Q-2 6 2 6l2-3", "©": "M2 0C-1 0-1 6 2 6s3-6 0-6Z M3 2Q1 1 1 3t2 1",
  "?": "M0 1q2-2 4 0t-2 3m0 2h.1",
};
const ACCENTS: Readonly<Record<string, string>> = {
  "\u0300": "M1-2l1 1", "\u0301": "M2-1l1-1", "\u0302": "M1-1l1-1 1 1",
  "\u0303": "M0-1q1-1.5 2-.5T4-2", "\u0308": "M1-1.5h.1m2 0h.1", "\u0327": "M2 6v1h-1",
};

/** Textura vetorial proporcional, com traço claro e contorno escuro na mesma posição. */
export function watermarkOverlay(width: number, height: number, label: string, opacity: number): Buffer {
  const lines = (label.toUpperCase().normalize("NFC").match(/.{1,32}(?:\s|$)|.{1,32}/gu) ?? [label])
    .map((line) => Array.from(line.trim()));
  const columns = Math.max(1, ...lines.map((line) => line.length));
  const tileWidth = Math.min(width, Math.max(160, Math.ceil(width / 4)));
  const tileHeight = Math.min(height, Math.max(80, Math.ceil(height / 6)));
  const scale = Math.min(tileWidth * 0.8 / (columns * 6), tileHeight / (16 + lines.length * 10), 4);
  const path = lines.map((characters, row) => characters.map((character, column) => {
    const [letter, ...accents] = character.normalize("NFD");
    const shape = GLYPHS[letter ?? "?"] ?? GLYPHS["?"];
    const x = column * 6 - characters.length * 3 + 1;
    const y = (row - (lines.length - 1) / 2) * 10 - 3;
    return `<path transform="translate(${x} ${y})" d="${shape}${accents.map((accent) => ACCENTS[accent] ?? "").join("")}"/>`;
  }).join("")).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><pattern id="watermark" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse">
      <defs><g id="label">${path}</g></defs>
      <g transform="translate(${tileWidth / 2} ${tileHeight / 2}) rotate(-24) scale(${scale})"
        fill="none" stroke-linecap="round" stroke-linejoin="round">
        <use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#label" stroke="#000" stroke-width="1.9" opacity="${Math.max(0.32, opacity)}"/>
        <use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#label" stroke="#fff" stroke-width="0.9" opacity="${opacity}"/>
      </g>
    </pattern></defs>
    <rect width="100%" height="100%" fill="url(#watermark)"/>
  </svg>`);
}
