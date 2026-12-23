// Los temas de MediVoz. Todos tienen las mismas claves; `colors.test.js` mide sus contrastes (WCAG AA o más).
// Las tarjetas son claras siempre. Lo que se dibuja directo sobre el fondo usa `onCanvas`, `onCanvasMuted`,
// `canvasAccent` y `canvasLine`, porque el fondo sí puede ser oscuro.
function palette(base) {
  return { surface: "#FFFFFF", onInk: "#FFFFFF", bar: "#FFFFFF", onCanvas: base.ink, onCanvasMuted: base.inkMuted, canvasAccent: base.brand, canvasLine: base.separator, ...base };
}

// "Menta y mar": el tema principal, de tonos suaves.
const green = palette({
  canvas: "#F0F8F6",
  surfaceMuted: "#E6F1EF",
  ink: "#1D3B3F",
  inkMuted: "#4A6266",
  alert: "#A3313F",
  alertSoft: "#FBE9EA",
  brand: "#1C6B70",
  // Tono más hondo para los paneles que van sobre el color de la marca.
  brandDeep: "#15565A",
  brandSoft: "#DBE6E7",
  separator: "#D3E0E1",
  control: "#728588",
  morning: "#CFEEDF",
  morningSoft: "#E7F7EF",
  afternoon: "#A6D6DC",
  afternoonSoft: "#D3EBED",
  night: "#24565C",
  nightSoft: "#3A666B"
});

// Los colores del logo: azul y amarillo encendidos.
const blue = palette({
  canvas: "#EDF1F8",
  surfaceMuted: "#EDF1F8",
  ink: "#13204A",
  inkMuted: "#4A5577",
  alert: "#A83A08",
  alertSoft: "#FFE5D5",
  brand: "#1D4FD7",
  brandDeep: "#1740B0",
  brandSoft: "#E3EBFC",
  separator: "#D9E0EE",
  control: "#7F8BAA",
  morning: "#FFD04F",
  morningSoft: "#FFE59F",
  afternoon: "#9AD7F7",
  afternoonSoft: "#C4E8FB",
  night: "#24306E",
  nightSoft: "#3A478C"
});

// Negro sobre blanco y bordes visibles. Con fondo claro los textos superan 7:1 (AAA).
const contrast = palette({
  canvas: "#FFFFFF",
  surfaceMuted: "#EFEFEF",
  ink: "#000000",
  inkMuted: "#262626",
  alert: "#7A2600",
  alertSoft: "#FFEDE2",
  brand: "#0B2E9E",
  brandDeep: "#061C66",
  brandSoft: "#E6ECFF",
  separator: "#000000",
  control: "#4A4A4A",
  morning: "#FFD04F",
  morningSoft: "#FFF1C7",
  afternoon: "#B5E3FA",
  afternoonSoft: "#E2F4FD",
  night: "#0E1645",
  nightSoft: "#2C3879"
});

// Con fondo oscuro la marca sube un poco de brillo para que los botones se distingan del fondo.
export const palettes = {
  verde: {
    light: green,
    dark: { ...green, canvas: "#0C1D20", bar: "#0C1D20", brand: "#1F7277", brandSoft: "#E0EAEB", onCanvas: "#EAF6F4", onCanvasMuted: "#A9C4C2", canvasAccent: "#A6D6DC", canvasLine: "#35514F" }
  },
  azul: {
    light: blue,
    dark: { ...blue, canvas: "#0B1330", bar: "#0B1330", brand: "#2B5CE3", onCanvas: "#F0F4FF", onCanvasMuted: "#B3BFDD", canvasAccent: "#FFD04F", canvasLine: "#36436F" }
  },
  contraste: {
    light: contrast,
    dark: { ...contrast, canvas: "#000000", bar: "#000000", brand: "#2350C4", onCanvas: "#FFFFFF", onCanvasMuted: "#E0E0E0", canvasAccent: "#FFD04F", canvasLine: "#FFFFFF" }
  }
};

// Con esta paleta se escribe la escala de texto de `typography.js`; cada tema la vuelve a pintar.
export const colors = green;
