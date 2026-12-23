import { THEMES } from "../settings/settingsStore";
import { palettes } from "./colors";

function luminance(hex) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const CARDS = ["surface", "surfaceMuted", "brandSoft"];
const MOMENTS = ["morning", "morningSoft", "afternoon", "afternoonSoft"];

// [texto, fondo] tal como se usan en las pantallas.
const TEXTS = [
  ...[...CARDS, ...MOMENTS].map((background) => ["ink", background]),
  ...["surface", "surfaceMuted"].map((background) => ["inkMuted", background]),
  ...["ink", "inkMuted", "brand", "brandDeep", "alert", "night", "nightSoft"].map((background) => ["onInk", background]),
  ["brand", "surface"],
  ["brand", "brandSoft"],
  ["brandDeep", "brandSoft"],
  ["alert", "surface"],
  ["alert", "alertSoft"],
  ...["onCanvas", "onCanvasMuted", "canvasAccent"].flatMap((text) => [[text, "canvas"], [text, "bar"]])
];

// Botones, íconos y controles: basta 3:1.
const SHAPES = [["brand", "canvas"], ["brand", "bar"], ["control", "surface"]];

const failures = (palette, pairs, minimum) =>
  pairs.map(([front, back]) => [`${front} / ${back}`, contrast(palette[front], palette[back])]).filter(([, ratio]) => ratio < minimum).map(([pair, ratio]) => `${pair} ${ratio.toFixed(2)}`);

describe("themes", () => {
  it("offers a palette for every theme of the settings", () => {
    expect(Object.keys(palettes)).toEqual(THEMES.map((option) => option.value));
  });

  Object.entries(palettes).forEach(([name, modes]) => {
    Object.entries(modes).forEach(([mode, palette]) => {
      it(`keeps ${name} ${mode} readable`, () => {
        expect(failures(palette, TEXTS, 4.5)).toEqual([]);
        expect(failures(palette, SHAPES, 3)).toEqual([]);
      });

      it(`keeps the cards of ${name} ${mode} light`, () => {
        expect(palette.surface).toBe("#FFFFFF");
        expect(Object.keys(palette).sort()).toEqual(Object.keys(palettes.verde.light).sort());
      });
    });
  });

  it("keeps the strong contrast theme above 7:1", () => {
    expect(failures(palettes.contraste.light, TEXTS, 7)).toEqual([]);
  });
});
