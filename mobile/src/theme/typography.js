import { colors } from "./colors";

// Bricolage Grotesque da la personalidad en títulos; el cuerpo usa la fuente del sistema
// para que respete la escala de texto del usuario sin perder legibilidad.
export const fonts = {
  display: "BricolageGrotesque_800ExtraBold",
  displayBold: "BricolageGrotesque_700Bold"
};

export const type = {
  display: { color: colors.ink, fontFamily: fonts.display, fontSize: 38, lineHeight: 42, letterSpacing: -0.8 },
  title: { color: colors.ink, fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.4 },
  headline: { color: colors.ink, fontFamily: fonts.displayBold, fontSize: 20, lineHeight: 25 },
  body: { color: colors.ink, fontSize: 18, lineHeight: 26 },
  bodyStrong: { color: colors.ink, fontSize: 18, fontWeight: "700", lineHeight: 26 },
  subhead: { color: colors.inkMuted, fontSize: 16, lineHeight: 23 },
  label: { color: colors.ink, fontSize: 16, fontWeight: "700", lineHeight: 22 },
  caption: { color: colors.inkMuted, fontSize: 13, fontWeight: "600", lineHeight: 17 }
};
