// Genera el logo de MediVoz ("pastilla que suena") en todos los tamaños de la app y la landing.
// Uso, desde landing/ (usa su paquete sharp): node ../docs/logos/generar.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const sharp = createRequire(`${root}landing/package.json`)("sharp");
const BLUE = "#1D4FD7";
const YELLOW = "#FFD04F";
const INK = "#13204A";

const wave = (d, color, width) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
// Dos ondas para tamaños normales; por debajo de 48 px se pierden, y se usa una sola más gruesa.
const mark = (top, bottom, waves) =>
  `<path d="M13 48V33a16 16 0 0 1 32 0V48z" fill="${top}"/><path d="M13 52V67a16 16 0 0 0 32 0V52z" fill="${bottom}"/>${wave("M57 37a20 20 0 0 1 0 26M71 24a37 37 0 0 1 0 52", waves, 9.5)}`;
const smallMark = (top, bottom, waves) =>
  `<path d="M17 47V34a18 18 0 0 1 36 0V47z" fill="${top}"/><path d="M17 53V66a18 18 0 0 0 36 0V53z" fill="${bottom}"/>${wave("M69 29a34 34 0 0 1 0 42", waves, 12)}`;

const svg = (content, { scale = 1, background = "", box = "0 0 100 100" } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${background}<g transform="translate(50 50) scale(${scale}) translate(-49.2 -50)">${content}</g></svg>`;
const square = `<rect width="100" height="100" fill="${BLUE}"/>`;
const rounded = `<rect width="100" height="100" rx="23" fill="${BLUE}"/>`;

const onBlue = mark("#fff", YELLOW, "#fff");
const white = (draw) => draw("#fff", "#fff", "#fff");
const files = {
  "docs/logos/medivoz.svg": svg(mark(BLUE, YELLOW, INK)),
  "docs/logos/medivoz-icono.svg": svg(onBlue, { scale: 0.8, background: rounded }),
  "docs/logos/medivoz-pequeno.svg": svg(smallMark("#fff", YELLOW, "#fff"), { scale: 0.98, background: rounded }),
  "landing/public/favicon.svg": svg(smallMark("#fff", YELLOW, "#fff"), { scale: 0.98, background: rounded }),
  "mobile/assets/logo.svg": svg(onBlue, { scale: 0.8, background: square })
};
for (const [path, content] of Object.entries(files)) writeFileSync(root + path, `${content}\n`);

const png = (path, content, size, opaque = false) => {
  const image = sharp(Buffer.from(content), { density: (72 * size) / 100 }).resize(size, size);
  return (opaque ? image.flatten({ background: BLUE }).removeAlpha() : image).png().toFile(`${root}mobile/assets/${path}`);
};
await Promise.all([
  png("icon.png", svg(onBlue, { scale: 0.88, background: square }), 1024, true),
  png("logo.png", svg(onBlue, { scale: 0.8, background: square }), 288),
  // Android recorta el icono adaptable: el dibujo queda dentro del círculo central del 61 %.
  png("adaptive-foreground.png", svg(onBlue, { scale: 0.56 }), 1024),
  png("adaptive-monochrome.png", svg(white(mark), { scale: 0.56 }), 1024),
  png("splash.png", svg(onBlue, { scale: 0.62 }), 512),
  png("favicon.png", svg(smallMark("#fff", YELLOW, "#fff"), { scale: 0.98, background: rounded }), 64),
  png("notification.png", svg(white(smallMark), { scale: 0.92 }), 96)
]);
