import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import { motion, useTheme } from "../theme";

// Respuesta al toque casi imperceptible (3% en 120 ms), según la receta de expo-animation.
// En el perfil equilibrado el elemento solo se atenúa y en ahorro cambia sin transición.
export function PressableScale({ children, disabled, style, contentStyle, onPress, ...props }) {
  const [pressed, setPressed] = useState(false);
  const { motionLevel } = useTheme();

  return (
    <Pressable
      {...props}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      pressRetentionOffset={16}
      style={style}
    >
      <Animated.View style={[motionLevel === "none" ? null : styles.animated, contentStyle, pressed ? (motionLevel === "full" ? styles.pressed : styles.dimmed) : null]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  animated: {
    transform: [{ scale: 1 }],
    transitionDuration: `${motion.fast}ms`,
    transitionProperty: ["transform", "opacity"],
    transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1)
  },
  pressed: { transform: [{ scale: 0.97 }] },
  dimmed: { opacity: 0.7 }
});
