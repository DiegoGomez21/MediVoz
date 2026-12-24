import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, withSpring, withTiming } from "react-native-reanimated";

import { useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";

const CORE = 92;
// Alto fijo: los aros crecen dentro de este espacio y nunca empujan los botones.
export const ORB_SIZE = 168;
const BAR_HEIGHT = 44;
// Alturas relativas de las barras: el centro sube más, como un ecualizador.
const BAR_SHAPE = [0.5, 0.8, 1, 0.8, 0.5];
const RINGS = [{ reach: 0.8, opacity: 0.16 }, { reach: 0.5, opacity: 0.22 }, { reach: 0.26, opacity: 0.32 }];
// Sube rápido con la voz y baja con suavidad, como un cuerpo con peso.
const FOLLOW = { damping: 16, stiffness: 220, mass: 0.6 };

// Las animaciones que se repiten son CSS de Reanimated: corren fuera de JavaScript y no se traban mientras la app
// graba o espera al servidor. Van como estilo directo porque react-native-web no las acepta en su hoja de estilos.
const loop = (animationName, duration, extra) => ({ animationName, animationDuration: `${duration}ms`, animationIterationCount: "infinite", animationTimingFunction: "ease-in-out", ...extra });
const BREATHE = loop({ from: { transform: [{ scale: 0.97 }] }, to: { transform: [{ scale: 1.04 }] } }, 1600, { animationDirection: "alternate" });
const SPIN = loop({ from: { transform: [{ rotate: "0deg" }] }, to: { transform: [{ rotate: "360deg" }] } }, 1300, { animationTimingFunction: "linear" });
const RIPPLE = (delay) => loop({ from: { opacity: 0.45, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: ORB_SIZE / CORE }] } }, 2100, { animationDelay: `${delay}ms`, animationFillMode: "backwards", animationTimingFunction: "ease-out" });
const TALK = (index) => loop({ from: { transform: [{ scaleY: 0.25 }] }, "50%": { transform: [{ scaleY: BAR_SHAPE[index] }] }, to: { transform: [{ scaleY: 0.4 }] } }, 460 + index * 70, { animationDelay: `${index * 90}ms`, animationDirection: "alternate" });
const BOUNCE = (index) => loop({ "0%": { opacity: 0.4, transform: [{ translateY: 0 }] }, "30%": { opacity: 1, transform: [{ translateY: -9 }] }, "60%": { opacity: 0.4, transform: [{ translateY: 0 }] } }, 1100, { animationDelay: `${index * 150}ms` });
const FADE = loop({ from: { opacity: 0.45 }, to: { opacity: 1 } }, 900, { animationDirection: "alternate" });

function LevelRing({ color, level, reach, opacity, moves }) {
  const style = useAnimatedStyle(() => ({
    opacity: withTiming(level.value > 0.04 ? opacity : opacity * 0.4, { duration: 160 }),
    transform: [{ scale: moves ? withSpring(1.06 + level.value * reach, FOLLOW) : 1 + reach }]
  }));
  return <Animated.View style={[styles.ring, { backgroundColor: color }, style]} />;
}

// Cada barra crece con `scaleY`, que no obliga a recalcular el diseño, y sigue al micrófono sin pasar por React.
function LevelBar({ color, level, shape }) {
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: withTiming(0.2 + Math.min(0.8, level.value * 1.15 * shape), { duration: 110 }) }] }));
  return <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />;
}

function Listening({ color, ink, level, animation }) {
  return (
    <>
      {animation === "none" ? null : RINGS.map((ring) => <LevelRing color={color} key={ring.reach} level={level} moves={animation === "full"} opacity={ring.opacity} reach={ring.reach} />)}
      <Animated.View style={[styles.core, { backgroundColor: color }, animation === "full" ? BREATHE : null]}>
        {BAR_SHAPE.map((shape, index) => (animation === "none" ? (
          <View key={index} style={[styles.bar, { backgroundColor: ink, transform: [{ scaleY: shape * 0.6 }] }]} />
        ) : (
          <LevelBar color={ink} key={index} level={level} shape={shape} />
        )))}
      </Animated.View>
    </>
  );
}

function Thinking({ color, ink, animation }) {
  return (
    <>
      <Animated.View style={[styles.arc, { borderColor: color, borderBottomColor: "transparent", borderLeftColor: "transparent" }, animation === "full" ? SPIN : animation === "reduced" ? FADE : null]} />
      <View style={[styles.core, { backgroundColor: color }]}>
        {[0, 1, 2].map((index) => <Animated.View key={index} style={[styles.dot, { backgroundColor: ink }, animation === "full" ? BOUNCE(index) : null]} />)}
      </View>
    </>
  );
}

function Speaking({ color, ink, animation }) {
  return (
    <>
      {animation === "full" ? [0, 700, 1400].map((delay) => <Animated.View key={delay} style={[styles.ring, { backgroundColor: color }, RIPPLE(delay)]} />) : null}
      <Animated.View style={[styles.core, { backgroundColor: color }, animation === "reduced" ? FADE : null]}>
        {BAR_SHAPE.map((shape, index) => <Animated.View key={index} style={[styles.bar, { backgroundColor: ink, transform: [{ scaleY: shape * 0.7 }] }, animation === "full" ? TALK(index) : null]} />)}
      </Animated.View>
    </>
  );
}

const FACES = { listening: Listening, connecting: Thinking, transcribing: Thinking, thinking: Thinking, speaking: Speaking };

/**
 * Muestra qué hace MediVoz sin tener que leer: los aros crecen con la voz de la persona, el arco gira mientras
 * piensa y las ondas salen cuando habla. `level` es un valor compartido de 0 a 1; `ink` se dibuja sobre `color`.
 */
export function VoiceOrb({ state, level, color, ink }) {
  const { motionLevel } = useTheme();
  const motion = useMotion();
  const Face = FACES[state];

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.orb}>
      {/* La cara cambia fundiéndose; entender y pensar son la misma, así el arco no salta entre una y otra. */}
      <Animated.View entering={motion.fade} exiting={motion.exit} key={Face.name} style={styles.face}>
        <Face animation={motionLevel} color={color} ink={ink} level={level} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  orb: { alignSelf: "center", height: ORB_SIZE, width: ORB_SIZE },
  face: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  core: { alignItems: "center", borderRadius: CORE / 2, flexDirection: "row", gap: 6, height: CORE, justifyContent: "center", width: CORE },
  ring: { borderRadius: CORE / 2, height: CORE, position: "absolute", width: CORE },
  arc: { borderRadius: (CORE + 28) / 2, borderWidth: 5, height: CORE + 28, position: "absolute", width: CORE + 28 },
  bar: { borderRadius: 4, height: BAR_HEIGHT, width: 7 },
  dot: { borderRadius: 6, height: 12, width: 12 }
});
