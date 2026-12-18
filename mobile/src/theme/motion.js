import { Easing, FadeIn, FadeInDown, FadeOut, FadeOutDown, LinearTransition } from "react-native-reanimated";

import { useTheme } from "./index";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// Animaciones de entrada, salida y reacomodo por perfil. Se crean una sola vez, fuera de los componentes.
// Solo animan opacidad y transform, que no obligan a recalcular el diseño en cada cuadro.
const PRESETS = {
  full: {
    enter: FadeInDown.duration(240).easing(EASE_OUT),
    exit: FadeOut.duration(160),
    layout: LinearTransition.duration(220).easing(EASE_OUT),
    fade: FadeIn.duration(160),
    toastEnter: FadeInDown.duration(260).easing(EASE_OUT),
    toastExit: FadeOutDown.duration(200).easing(EASE_OUT)
  },
  reduced: {
    enter: FadeIn.duration(160),
    exit: FadeOut.duration(120),
    layout: undefined,
    fade: FadeIn.duration(120),
    toastEnter: FadeIn.duration(160),
    toastExit: FadeOut.duration(120)
  },
  none: {}
};

export function useMotion() {
  const { motionLevel } = useTheme();
  return { level: motionLevel, ...PRESETS[motionLevel] };
}
