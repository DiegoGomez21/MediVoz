import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "../components/PressableScale";
import { tapLight } from "../feedback/haptics";
import { COMPACT_WIDTH, CONTENT_MAX_WIDTH, makeStyles, motion, useTheme } from "../theme";

const VOICE_BUTTON_SIZE = 80;
const COMPACT_VOICE_BUTTON_SIZE = 68;
// Las etiquetas no siguen el tamaño de texto de la app: cinco destinos deben caber siempre en una fila.
const LABEL_MAX_SCALE = 1.15;

function TabItem({ tab, isActive, isCompact, onSelect }) {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <Pressable
      accessibilityLabel={tab.accessibilityLabel}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      onPress={() => {
        if (!isActive) {
          tapLight();
        }
        onSelect(tab.key);
      }}
      style={styles.tab}
    >
      <Animated.View style={[styles.indicator, theme.motionLevel === "none" ? null : styles.indicatorAnimated, isActive ? styles.indicatorActive : null]} />
      <Ionicons color={isActive ? theme.colors.coral : theme.colors.inkMuted} name={isActive ? tab.icon : `${tab.icon}-outline`} size={26} />
      <Text maxFontSizeMultiplier={LABEL_MAX_SCALE} numberOfLines={1} style={[styles.label, isCompact ? styles.labelCompact : null, isActive ? styles.labelActive : null]}>{tab.label}</Text>
    </Pressable>
  );
}

// Barra inspirada en la referencia: superficie blanca con esquinas superiores redondeadas y
// un botón circular elevado en el centro. El anillo del color del lienzo simula la muesca.
export function TabBar({ tabs, voiceTab, activeKey, onSelect }) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  // En celulares de 320 px la barra usa medidas compactas para que "Inventario" quepa.
  const isCompact = width < COMPACT_WIDTH;
  const half = Math.ceil(tabs.length / 2);
  const isVoiceActive = activeKey === voiceTab.key;
  const buttonSize = isCompact ? COMPACT_VOICE_BUTTON_SIZE : VOICE_BUTTON_SIZE;

  return (
    <View style={[styles.bar, theme.isHighContrast ? styles.barOutlined : null, { paddingBottom: Math.max(insets.bottom, theme.spacing.smd) }]}>
      <View accessibilityRole="tablist" style={[styles.row, isCompact ? styles.rowCompact : null]}>
        {tabs.slice(0, half).map((tab) => <TabItem isActive={tab.key === activeKey} isCompact={isCompact} key={tab.key} onSelect={onSelect} tab={tab} />)}
        <View style={[styles.voiceSlot, { width: buttonSize + theme.spacing.xs }]}>
          <PressableScale
            accessibilityLabel={voiceTab.accessibilityLabel}
            accessibilityRole="tab"
            accessibilityState={{ selected: isVoiceActive }}
            contentStyle={[styles.voiceButton, { height: buttonSize, width: buttonSize }, isVoiceActive ? styles.voiceButtonActive : null]}
            onPress={() => onSelect(voiceTab.key)}
            style={{ marginTop: -(buttonSize / 2 + theme.spacing.xs) }}
          >
            <Ionicons color={theme.colors.onInk} name="mic" size={isCompact ? 26 : 30} />
          </PressableScale>
          <Text maxFontSizeMultiplier={LABEL_MAX_SCALE} numberOfLines={1} style={[styles.label, isCompact ? styles.labelCompact : null, isVoiceActive ? styles.labelActive : null]}>{voiceTab.label}</Text>
        </View>
        {tabs.slice(half).map((tab) => <TabItem isActive={tab.key === activeKey} isCompact={isCompact} key={tab.key} onSelect={onSelect} tab={tab} />)}
      </View>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  bar: {
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    bottom: 0,
    boxShadow: theme.shadows.bar,
    left: 0,
    paddingTop: theme.spacing.sm,
    position: "absolute",
    right: 0
  },
  barOutlined: {
    borderColor: theme.colors.ink,
    borderTopWidth: 2
  },
  row: {
    alignItems: "flex-end",
    alignSelf: "center",
    flexDirection: "row",
    maxWidth: CONTENT_MAX_WIDTH,
    paddingHorizontal: theme.spacing.sm,
    width: "100%"
  },
  rowCompact: {
    paddingHorizontal: theme.spacing.xs
  },
  tab: {
    alignItems: "center",
    flex: 1,
    gap: theme.spacing.xs,
    justifyContent: "flex-end",
    minHeight: 56
  },
  indicator: {
    backgroundColor: theme.colors.coral,
    borderRadius: theme.radius.full,
    height: 4,
    opacity: 0,
    width: 24
  },
  indicatorAnimated: {
    transitionDuration: `${motion.fast}ms`,
    transitionProperty: "opacity"
  },
  indicatorActive: {
    opacity: 1
  },
  label: {
    color: theme.colors.inkMuted,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 17
  },
  labelCompact: {
    fontSize: 12,
    letterSpacing: -0.2
  },
  // Solo cambia el color: un peso mayor ensancha la etiqueta y "Inventario" se corta.
  labelActive: {
    color: theme.colors.ink
  },
  voiceSlot: {
    alignItems: "center",
    gap: theme.spacing.xs
  },
  voiceButton: {
    alignItems: "center",
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.canvas,
    borderRadius: theme.radius.full,
    borderWidth: 6,
    boxShadow: theme.shadows.raised,
    justifyContent: "center"
  },
  voiceButtonActive: {
    backgroundColor: theme.colors.coral
  }
}));
