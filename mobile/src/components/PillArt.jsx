import { View } from "react-native";

import { useTheme } from "../theme";

/** Dibujo de la pastilla: tableta ranurada o cápsula. Es decorativo, el nombre siempre va escrito. */
export function PillArt({ unit = "tableta", size = 44, shade }) {
  const { colors } = useTheme();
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
            <View style={{ backgroundColor: "#F28C52", height, marginLeft: width / 2, width: width / 2 }} />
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
