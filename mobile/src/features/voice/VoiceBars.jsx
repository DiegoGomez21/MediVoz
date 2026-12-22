import { View } from "react-native";
import Animated from "react-native-reanimated";

import { useTheme } from "../../theme";

// Latido de "pensando" y "transcribiendo": solo cambia la opacidad.
// Es un objeto de estilo directo (no pasa por makeStyles) porque las animaciones CSS
// de Reanimated no son válidas en la hoja de estilos de react-native-web.
const PULSE_STYLE = {
  animationDirection: "alternate",
  animationDuration: "700ms",
  animationIterationCount: "infinite",
  animationName: { from: { opacity: 0.35 }, to: { opacity: 1 } },
  animationTimingFunction: "ease-in-out"
};

// Alturas relativas de las barras: el centro sube más, como un ecualizador.
const BAR_SHAPE = [0.35, 0.6, 0.85, 1, 0.85, 0.6, 0.35];

export function Pulse({ children, style }) {
  const theme = useTheme();
  return <Animated.View style={[style, theme.motionLevel === "full" ? PULSE_STYLE : null]}>{children}</Animated.View>;
}

/** Barras que suben con la voz; mientras MediVoz piensa o habla, laten. */
export function VoiceBars({ level, color, isListening }) {
  const theme = useTheme();
  const isAnimated = theme.motionLevel !== "none";
  const bars = (
    <View style={{ alignItems: "center", alignSelf: "center", flexDirection: "row", gap: 8, height: 56 }}>
      {BAR_SHAPE.map((shape, index) => (
        <View key={index} style={{ backgroundColor: color, borderRadius: 9999, height: 12 + Math.round((isListening && isAnimated ? level * 40 : 14) * shape), width: 8 }} />
      ))}
    </View>
  );
  return isListening ? bars : <Pulse>{bars}</Pulse>;
}
