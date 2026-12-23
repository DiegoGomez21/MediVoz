import { useEffect } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { dismissToast, useToast } from "../feedback/toastStore";
import { CONTENT_MAX_WIDTH, makeStyles, useTheme } from "../theme";
import { useMotion } from "../theme/motion";
import { PressableScale } from "./PressableScale";

const VISIBLE_MS = 4500;
const VISIBLE_WITH_ACTION_MS = 7000;

// Muestra el aviso activo sobre la barra inferior. Entra y sale por el mismo lado.
export function ToastHost({ bottomOffset }) {
  const toast = useToast();
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const timer = setTimeout(() => dismissToast(toast.id), toast.actionLabel ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) {
    return null;
  }

  const icon = toast.tone === "success" ? "checkmark-circle" : toast.tone === "danger" ? "alert-circle" : "information-circle";

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + bottomOffset }]}>
      <Animated.View accessibilityLiveRegion="polite" accessibilityRole="alert" entering={motion.toastEnter} exiting={motion.toastExit} key={toast.id} style={styles.toast}>
        <Ionicons color={theme.colors.onInk} name={icon} size={24} />
        <Text style={styles.message}>{toast.message}</Text>
        {toast.actionLabel ? (
          <PressableScale
            accessibilityLabel={toast.actionLabel}
            accessibilityRole="button"
            contentStyle={styles.action}
            onPress={() => {
              dismissToast(toast.id);
              toast.onAction?.();
            }}
          >
            <Text style={styles.actionText}>{toast.actionLabel}</Text>
          </PressableScale>
        ) : null}
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  // El contenedor ocupa el ancho y centra el aviso, que no crece más que el contenido de la app.
  host: {
    alignItems: "center",
    left: 0,
    paddingHorizontal: theme.spacing.md,
    position: "absolute",
    right: 0
  },
  toast: {
    alignItems: "center",
    backgroundColor: theme.colors.ink,
    // Con fondo oscuro el borde separa el aviso del fondo.
    borderColor: theme.colors.canvasAccent,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    borderWidth: theme.isDark ? 2 : 0,
    boxShadow: theme.shadows.raised,
    flexDirection: "row",
    gap: theme.spacing.smd,
    maxWidth: CONTENT_MAX_WIDTH - theme.spacing.md * 2,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.smd,
    width: "100%"
  },
  message: {
    ...theme.type.label,
    color: theme.colors.onInk,
    flex: 1
  },
  action: {
    borderColor: theme.colors.onInk,
    borderRadius: theme.radius.full,
    borderWidth: 2,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: theme.spacing.md
  },
  actionText: {
    ...theme.type.label,
    color: theme.colors.onInk
  }
}));
