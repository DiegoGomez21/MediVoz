// Paleta MediVoz: lienzo gris salvia, tinta verde profunda y coral para lo que pide atención.
// Contrastes (WCAG) sobre blanco: ink 16.5:1, inkMuted 7.1:1, coral 5.9:1, teal 6.4:1.
// El coral también pasa 4.5:1 sobre el lienzo (5.1:1) y sobre coralSoft (4.8:1).
export const colors = {
  canvas: "#ECEFED",
  surface: "#FFFFFF",
  surfaceMuted: "#F4F6F5",
  ink: "#16211F",
  inkMuted: "#4E5B57",
  onInk: "#FFFFFF",
  coral: "#B8352A",
  coralSoft: "#FBE4E0",
  teal: "#0F6B5F",
  tealSoft: "#DCEFEA",
  separator: "#DDE3E0"
};

// Alto contraste: negro sobre blanco y bordes visibles. Todos los textos superan 7:1 (AAA):
// inkMuted 15.1:1, coral 9.1:1 y teal 9.8:1 sobre blanco; coral 7.8:1 sobre coralSoft.
export const highContrastColors = {
  canvas: "#FFFFFF",
  surface: "#FFFFFF",
  surfaceMuted: "#EFEFEF",
  ink: "#000000",
  inkMuted: "#262626",
  onInk: "#FFFFFF",
  coral: "#8C1D14",
  coralSoft: "#FFE9E5",
  teal: "#004D43",
  tealSoft: "#DFF3EE",
  separator: "#000000"
};
