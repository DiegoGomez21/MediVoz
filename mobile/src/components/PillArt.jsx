import { View } from "react-native";

import { useTheme } from "../theme";

const ACCENT = "#F28C52";

// Piezas de cada dibujo en un cuadro de 100: x, y, ancho, alto, redondeo y color ("body", "line" o "accent").
const DRAWINGS = {
  jarabe: [[36, 6, 28, 14, 5, "accent"], [42, 18, 16, 10, 0, "line"], [24, 29, 52, 65, 14, "line"], [24, 26, 52, 63, 14, "body"], [24, 50, 52, 24, 0, "accent"]],
  gotas: [[43, 4, 14, 16, 7, "line"], [36, 18, 28, 14, 5, "accent"], [28, 35, 44, 59, 14, "line"], [28, 32, 44, 57, 14, "body"], [44, 50, 12, 20, 6, "accent"]],
  crema: [[24, 10, 52, 8, 3, "line"], [27, 18, 46, 58, 8, "body"], [27, 36, 46, 20, 0, "accent"], [38, 77, 24, 15, 5, "line"]],
  inhalador: [[34, 6, 30, 34, 7, "accent"], [28, 30, 42, 63, 10, "line"], [28, 28, 42, 60, 10, "body"], [10, 64, 34, 24, 7, "body"], [10, 64, 8, 24, 4, "line"]],
  inyección: [[48, 0, 4, 24, 2, "line"], [43, 20, 14, 10, 3, "line"], [35, 28, 30, 48, 6, "body"], [35, 50, 30, 26, 6, "accent"], [46, 74, 8, 16, 0, "line"], [34, 88, 32, 8, 4, "line"]]
};

/** Dibujo de cómo viene la medicina: tableta, cápsula, jarabe, gotas... Es decorativo, el nombre siempre va escrito. */
export function PillArt({ unit = "tableta", size = 44, shade }) {
  const { colors } = useTheme();
  if (DRAWINGS[unit]) {
    const paint = { body: colors.surface, line: shade ?? "#B9C4DC", accent: ACCENT };
    const at = (value) => (value * size) / 100;
    return (
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: size, transform: unit === "inyección" ? [{ rotate: "40deg" }] : [], width: size }}>
        {DRAWINGS[unit].map(([left, top, width, height, radius, color], index) => (
          <View key={index} style={{ backgroundColor: paint[color], borderRadius: at(radius), height: at(height), left: at(left), position: "absolute", top: at(top), width: at(width) }} />
        ))}
      </View>
    );
  }
  const line = shade ?? "#B9C4DC";
  const lift = Math.max(2, size * 0.09);

  if (unit === "cápsula") {
    const width = size * 0.86;
    const height = size * 0.4;
    const body = { borderRadius: height / 2, height, position: "absolute", width };
    return (
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignItems: "center", height: size, justifyContent: "center", width: size }}>
        <View style={{ height: height + lift, transform: [{ rotate: "-35deg" }], width }}>
          <View style={[body, { backgroundColor: line, top: lift }]} />
          <View style={[body, { backgroundColor: colors.surface, overflow: "hidden" }]}>
            <View style={{ backgroundColor: ACCENT, height, marginLeft: width / 2, width: width / 2 }} />
          </View>
        </View>
      </View>
    );
  }

  const width = size * 0.86;
  const height = size * 0.76;
  const disc = { borderRadius: size, height, position: "absolute", width };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ alignItems: "center", height: size, justifyContent: "center", width: size }}>
      <View style={{ height: height + lift, width }}>
        <View style={[disc, { backgroundColor: line, top: lift }]} />
        <View style={[disc, { alignItems: "center", backgroundColor: colors.surface, justifyContent: "center" }]}>
          <View style={{ backgroundColor: line, borderRadius: 2, height: Math.max(2, size * 0.055), transform: [{ rotate: "-28deg" }], width: width * 0.72 }} />
        </View>
      </View>
    </View>
  );
}
