import { colors } from "./colors";

// Bricolage Grotesque da la personalidad en títulos; el cuerpo usa la fuente del sistema
// para que respete la escala de texto del usuario sin perder legibilidad.
export const fonts = {
  display: "BricolageGrotesque_800ExtraBold",
  displayBold: "BricolageGrotesque_700Bold"
};

export const type = {
  display: { color: colors.ink, fontFamily: fonts.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.6 },
  title: { color: colors.ink, fontFamily: fonts.display, fontSize: 22, lineHeight: 27, letterSpacing: -0.3 },
  headline: { color: colors.ink, fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 22 },
  body: { color: colors.ink, fontSize: 16, lineHeight: 23 },
  bodyStrong: { color: colors.ink, fontSize: 16, fontWeight: "700", lineHeight: 23 },
  subhead: { color: colors.inkMuted, fontSize: 14, lineHeight: 20 },
  label: { color: colors.ink, fontSize: 15, fontWeight: "700", lineHeight: 20 },
  caption: { color: colors.inkMuted, fontSize: 12, fontWeight: "600", lineHeight: 16 }
};
