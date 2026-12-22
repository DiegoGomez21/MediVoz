import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { makeStyles, useTheme } from "../theme";
import { PressableScale } from "./PressableScale";

// `palette` permite un color propio, como los de cada momento del día.
function paletteOf(variant, colors) {
  const palettes = {
    primary: { background: colors.brand, foreground: colors.onInk },
    secondary: { background: colors.surfaceMuted, foreground: colors.ink },
    destructive: { background: colors.alertSoft, foreground: colors.alert },
    danger: { background: colors.alert, foreground: colors.onInk },
    // Para botones sobre una superficie de color.
    inverse: { background: colors.surface, foreground: colors.ink }
  };
  return palettes[variant];
}

export function Button({ title, accessibilityLabel, icon, variant = "primary", size = "md", palette: ownPalette, loading, disabled, onPress, style }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = ownPalette ?? paletteOf(variant, theme.colors);
  const isDisabled = Boolean(disabled || loading);
  const outlined = theme.isHighContrast && !ownPalette && ["secondary", "destructive", "inverse"].includes(variant);

  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      contentStyle={[
        styles.content,
        size === "lg" ? styles.large : styles.medium,
        { backgroundColor: palette.background },
        outlined ? { borderColor: palette.foreground, borderWidth: 2 } : null,
        isDisabled ? styles.disabled : null
      ]}
      disabled={isDisabled}
      onPress={onPress}
      style={style}
    >
      {loading ? <ActivityIndicator color={palette.foreground} /> : null}
      {!loading && icon ? <Ionicons color={palette.foreground} name={icon} size={theme.font(22)} /> : null}
      <Text style={[size === "lg" ? styles.largeTitle : styles.title, { color: palette.foreground }]}>{title}</Text>
    </PressableScale>
  );
}

const CONFIRM_TIMEOUT_MS = 5000;

// Acción destructiva en dos pasos: el primer toque pide confirmación y el segundo ejecuta.
// Si no se confirma en unos segundos, el botón vuelve a su estado inicial.
export function ConfirmButton({ title, confirmTitle = "Confirmar", accessibilityLabel, icon, onConfirm, disabled, style }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handlePress = () => {
    clearTimeout(timer.current);
    if (armed) {
      setArmed(false);
      return onConfirm();
    }
    setArmed(true);
    timer.current = setTimeout(() => setArmed(false), CONFIRM_TIMEOUT_MS);
    return undefined;
  };

  return (
    <Button
      accessibilityLabel={armed ? `Confirmar: ${accessibilityLabel ?? title}` : accessibilityLabel ?? title}
      disabled={disabled}
      icon={armed ? "alert-circle" : icon}
      onPress={handlePress}
      style={style}
      title={armed ? confirmTitle : title}
      variant={armed ? "danger" : "destructive"}
    />
  );
}

const useStyles = makeStyles((theme) => ({
  content: {
    alignItems: "center",
    borderCurve: "continuous",
    borderRadius: 18,
    flexDirection: "row",
    gap: theme.spacing.sm,
    justifyContent: "center",
    paddingVertical: theme.spacing.sm
  },
  medium: {
    minHeight: 52,
    paddingHorizontal: theme.spacing.md
  },
  large: {
    minHeight: 58,
    paddingHorizontal: theme.spacing.mdl
  },
  // flexShrink deja que el texto baje de línea en pantallas angostas o con letra grande.
  title: {
    flexShrink: 1,
    fontSize: theme.font(17),
    fontFamily: theme.fonts.bold,
    textAlign: "center"
  },
  largeTitle: {
    flexShrink: 1,
    fontSize: theme.font(19),
    fontFamily: theme.fonts.bold,
    textAlign: "center"
  },
  disabled: {
    opacity: 0.5
  }
}));
