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

export function Pulse({ children, style }) {
  const theme = useTheme();
  return <Animated.View style={[style, theme.motionLevel === "full" ? PULSE_STYLE : null]}>{children}</Animated.View>;
}
