import { useMemo } from "react";
import { StyleSheet } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { textScaleOf, useSettings } from "../settings/settingsStore";
import { colors, highContrastColors } from "./colors";
import { spacing } from "./spacing";
import { fonts, type } from "./typography";

export { colors, highContrastColors } from "./colors";
export { spacing } from "./spacing";
export { fonts, type } from "./typography";

export const radius = {
  sm: 12,
  md: 18,
  lg: 28,
  full: 9999
};

export const shadows = {
  card: "0 1px 2px rgba(22, 33, 31, 0.06)",
  bar: "0 -4px 20px rgba(22, 33, 31, 0.07)",
  raised: "0 8px 18px rgba(22, 33, 31, 0.28)"
};

const NO_SHADOWS = { card: undefined, bar: undefined, raised: undefined };

export const motion = {
  fast: 120,
  base: 220
};

// Espacio que el contenido deja libre para no quedar debajo de la barra inferior.
export const TAB_BAR_CLEARANCE = 128;

// Por debajo de este ancho (celulares de 320 px) los títulos y la barra inferior usan medidas compactas.
export const COMPACT_WIDTH = 360;

// Ancho máximo del contenido: en tabletas y web la app no se estira de borde a borde.
export const CONTENT_MAX_WIDTH = 640;

// Los títulos ya son grandes: crecen la mitad que el texto de lectura para no
// empujar la acción principal fuera de la primera pantalla.
const HEADING_STYLES = ["display", "title"];

function headingScale(scale) {
  return 1 + (scale - 1) / 2;
}

function scaleType(scale, palette) {
  const scaled = {};
  Object.entries(type).forEach(([name, style]) => {
    const styleScale = HEADING_STYLES.includes(name) ? headingScale(scale) : scale;
    scaled[name] = {
      ...style,
      color: style.color === colors.inkMuted ? palette.inkMuted : palette.ink,
      fontSize: Math.round(style.fontSize * styleScale),
      lineHeight: Math.round(style.lineHeight * styleScale)
    };
  });
  return scaled;
}

// Nivel de movimiento: "full" anima con desplazamiento, "reduced" solo atenúa y "none" no anima.
function motionLevel(performance, systemReducedMotion) {
  if (performance === "ahorro") {
    return "none";
  }
  return performance === "equilibrado" || systemReducedMotion ? "reduced" : "full";
}

const themeCache = new Map();

export function buildTheme(settings, systemReducedMotion = false) {
  const key = `${settings.textSize}|${settings.highContrast}|${settings.performance}|${systemReducedMotion}`;
  if (!themeCache.has(key)) {
    const palette = settings.highContrast ? highContrastColors : colors;
    const textScale = textScaleOf(settings);
    themeCache.set(key, {
      colors: palette,
      fonts,
      spacing,
      radius,
      textScale,
      type: scaleType(textScale, palette),
      shadows: settings.performance === "ahorro" ? NO_SHADOWS : shadows,
      // En alto contraste lienzo y superficies son blancos: el borde es lo que separa las tarjetas.
      surfaceBorder: settings.highContrast ? { borderColor: palette.ink, borderWidth: 2 } : null,
      isHighContrast: settings.highContrast,
      motionLevel: motionLevel(settings.performance, systemReducedMotion),
      font: (size) => Math.round(size * textScale),
      headingFont: (size) => Math.round(size * headingScale(textScale))
    });
  }
  return themeCache.get(key);
}

export function useTheme() {
  const settings = useSettings();
  const systemReducedMotion = useReducedMotion();
  return buildTheme(settings, Boolean(systemReducedMotion));
}

// Crea un hook de estilos que depende del tema. Los estilos se generan una vez por tema.
export function makeStyles(factory) {
  const cache = new WeakMap();
  return function useStyles() {
    const theme = useTheme();
    return useMemo(() => {
      if (!cache.has(theme)) {
        cache.set(theme, StyleSheet.create(factory(theme)));
      }
      return cache.get(theme);
    }, [theme]);
  };
}
