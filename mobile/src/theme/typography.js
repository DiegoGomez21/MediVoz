import { colors } from "./colors";

// Wix Madefor Text: letras abiertas y ceros sin raya, para que "50 mg" no se confunda.
// En Android cada peso es una familia aparte: se usa `fontFamily`, no `fontWeight`.
export const fonts = {
  regular: "WixMadeforText_400Regular",
  semibold: "WixMadeforText_600SemiBold",
  bold: "WixMadeforText_700Bold"
};

export const type = {
  display: { color: colors.ink, fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  title: { color: colors.ink, fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.1 },
  headline: { color: colors.ink, fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  body: { color: colors.ink, fontFamily: fonts.regular, fontSize: 17, lineHeight: 24 },
  bodyStrong: { color: colors.ink, fontFamily: fonts.bold, fontSize: 17, lineHeight: 24 },
  subhead: { color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  label: { color: colors.ink, fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
  caption: { color: colors.inkMuted, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 }
};
