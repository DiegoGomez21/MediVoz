import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "../components/PressableScale";
import { tapLight } from "../feedback/haptics";
import { COMPACT_WIDTH, CONTENT_MAX_WIDTH, makeStyles, useTheme } from "../theme";

// Las etiquetas crecen poco con el tamaño de letra del celular: los tres destinos deben caber en una fila.
const LABEL_MAX_SCALE = 1.15;

function TabItem({ tab, isActive, onSelect }) {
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
      <Ionicons color={isActive ? theme.colors.canvasAccent : theme.colors.onCanvasMuted} name={isActive ? tab.icon : `${tab.icon}-outline`} size={26} />
      <Text maxFontSizeMultiplier={LABEL_MAX_SCALE} numberOfLines={1} style={[styles.label, isActive ? styles.labelActive : null]}>{tab.label}</Text>
    </Pressable>
  );
}

/** Tres destinos: lo de hoy, hablar (el botón grande) y las medicinas. */
export function TabBar({ tabs, voiceTab, activeKey, onSelect }) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const styles = useStyles();
  const isCompact = useWindowDimensions().width < COMPACT_WIDTH;
  const [first, last] = tabs;

  return (
    <View style={[styles.bar, theme.isHighContrast ? styles.barOutlined : null, { paddingBottom: Math.max(insets.bottom, theme.spacing.md) }]}>
      <View accessibilityRole="tablist" style={styles.row}>
        <TabItem isActive={first.key === activeKey} onSelect={onSelect} tab={first} />
        <PressableScale
          accessibilityLabel={voiceTab.accessibilityLabel}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeKey === voiceTab.key }}
          contentStyle={[styles.voiceButton, isCompact ? styles.voiceButtonCompact : null]}
          onPress={() => onSelect(voiceTab.key)}
        >
          <Ionicons color={theme.colors.onInk} name="mic" size={26} />
          <Text maxFontSizeMultiplier={LABEL_MAX_SCALE} style={styles.voiceLabel}>{voiceTab.label}</Text>
        </PressableScale>
        <TabItem isActive={last.key === activeKey} onSelect={onSelect} tab={last} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  bar: {
    backgroundColor: theme.colors.bar,
    borderTopColor: theme.colors.canvasLine,
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    paddingTop: 10,
    position: "absolute",
    right: 0
  },
  barOutlined: { borderTopWidth: 2 },
  row: {
    alignItems: "center",
    alignSelf: "center",
    flexDirection: "row",
    gap: theme.spacing.sm,
    maxWidth: CONTENT_MAX_WIDTH,
    paddingHorizontal: theme.spacing.smd,
    width: "100%"
  },
  tab: { alignItems: "center", flex: 1, gap: theme.spacing.xs, justifyContent: "center", minHeight: 60 },
  label: { color: theme.colors.onCanvasMuted, fontFamily: theme.fonts.bold, fontSize: 15, lineHeight: 19 },
  labelActive: { color: theme.colors.canvasAccent },
  voiceButton: {
    alignItems: "center",
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radius.full,
    flexDirection: "row",
    gap: theme.spacing.sm,
    height: 60,
    justifyContent: "center",
    width: 148
  },
  voiceButtonCompact: { width: 124 },
  voiceLabel: { color: theme.colors.onInk, fontFamily: theme.fonts.bold, fontSize: 19, lineHeight: 24 }
}));
