import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useScreenActions } from "../navigation/ScreenActions";
import { COMPACT_WIDTH, CONTENT_MAX_WIDTH, makeStyles, TAB_BAR_CLEARANCE, useTheme } from "../theme";
import { PressableScale } from "./PressableScale";

export function IconButton({ icon, accessibilityLabel, onPress }) {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <PressableScale accessibilityLabel={accessibilityLabel} accessibilityRole="button" contentStyle={[styles.iconButton, theme.surfaceBorder]} onPress={onPress}>
      <Ionicons color={theme.colors.ink} name={icon} size={24} />
    </PressableScale>
  );
}

export function Screen({ title, eyebrow, description, onBack, backLabel = "Volver", aside, hideSettings, scrollRef, children }) {
  const theme = useTheme();
  const styles = useStyles();
  const { openSettings } = useScreenActions();
  const showSettings = Boolean(openSettings) && !hideSettings;
  const isCompact = useWindowDimensions().width < COMPACT_WIDTH;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" ref={scrollRef} style={styles.scroll}>
        {onBack ? (
          <PressableScale accessibilityLabel="Volver" accessibilityRole="button" contentStyle={styles.back} onPress={onBack} style={styles.backItem}>
            <Ionicons color={theme.colors.onCanvas} name="chevron-back" size={24} />
            <Text style={styles.backText}>{backLabel}</Text>
          </PressableScale>
        ) : null}
        {eyebrow || showSettings ? (
          <View style={styles.top}>
            <Text style={styles.eyebrow}>{eyebrow}</Text>
            {showSettings ? <IconButton accessibilityLabel="Abrir ajustes" icon="options-outline" onPress={openSettings} /> : null}
          </View>
        ) : null}
        {title ? (
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text accessibilityRole="header" style={[styles.title, isCompact ? styles.titleCompact : null]}>{title}</Text>
              {description ? <Text style={styles.description}>{description}</Text> : null}
            </View>
            {aside}
          </View>
        ) : null}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Section({ title, action, children, style }) {
  const styles = useStyles();

  return (
    <View style={[styles.section, style]}>
      {title ? (
        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

// Grupo plegable: cerrado muestra un resumen de una línea, así una lista larga de opciones cabe en una pantalla.
export function Disclosure({ title, summary, icon, defaultOpen = false, children }) {
  const theme = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Surface style={styles.disclosure}>
      <PressableScale
        accessibilityLabel={title}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        contentStyle={styles.disclosureHeader}
        onPress={() => setOpen((current) => !current)}
      >
        {icon ? <Ionicons color={theme.colors.brand} name={icon} size={22} /> : null}
        <View style={styles.disclosureText}>
          <Text accessibilityRole="header" style={styles.disclosureTitle}>{title}</Text>
          {summary && !open ? <Text numberOfLines={1} style={styles.disclosureSummary}>{summary}</Text> : null}
        </View>
        <Ionicons color={theme.colors.inkMuted} name={open ? "chevron-up" : "chevron-down"} size={22} />
      </PressableScale>
      {open ? <View style={styles.disclosureBody}>{children}</View> : null}
    </Surface>
  );
}

export function Surface({ children, style }) {
  const theme = useTheme();
  const styles = useStyles();

  return <View style={[styles.surface, theme.surfaceBorder, style]}>{children}</View>;
}

export function Notice({ tone = "danger", onRetry, children }) {
  const theme = useTheme();
  const styles = useStyles();
  const isDanger = tone === "danger";
  const color = isDanger ? theme.colors.alert : theme.colors.brand;

  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: isDanger ? theme.colors.alertSoft : theme.colors.brandSoft }]}>
      <View style={styles.noticeBody}>
        <Ionicons color={color} name={isDanger ? "alert-circle" : "information-circle"} size={22} />
        <Text style={[styles.noticeText, { color }]}>{children}</Text>
      </View>
      {onRetry ? (
        <PressableScale accessibilityLabel="Reintentar" accessibilityRole="button" contentStyle={[styles.retry, { borderColor: color }]} onPress={onRetry}>
          <Ionicons color={color} name="refresh" size={20} />
          <Text style={[styles.noticeText, styles.retryText, { color }]}>Reintentar</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  flex: {
    flex: 1
  },
  scroll: {
    backgroundColor: theme.colors.canvas,
    flex: 1
  },
  container: {
    alignSelf: "center",
    gap: theme.spacing.md,
    maxWidth: CONTENT_MAX_WIDTH,
    paddingBottom: TAB_BAR_CLEARANCE,
    paddingHorizontal: theme.spacing.mdl,
    paddingTop: theme.spacing.md,
    width: "100%"
  },
  top: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.smd,
    minHeight: 48
  },
  backItem: { alignSelf: "flex-start" },
  back: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.xs,
    marginLeft: -theme.spacing.sm,
    minHeight: 48,
    paddingRight: theme.spacing.smd
  },
  backText: { ...theme.type.body, color: theme.colors.onCanvas, fontFamily: theme.fonts.semibold },
  header: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing.smd
  },
  // Con letra muy grande el botón baja de línea en vez de partir las palabras del título.
  headerText: {
    flexBasis: theme.headingFont(170),
    flexGrow: 1,
    flexShrink: 1,
    gap: theme.spacing.xs
  },
  eyebrow: { ...theme.type.subhead, color: theme.colors.onCanvasMuted, flex: 1, fontFamily: theme.fonts.semibold },
  title: { ...theme.type.display, color: theme.colors.onCanvas },
  titleCompact: { fontSize: theme.headingFont(26), lineHeight: theme.headingFont(30) },
  description: { ...theme.type.subhead, color: theme.colors.onCanvasMuted },
  iconButton: {
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.full,
    height: 48,
    justifyContent: "center",
    width: 48
  },
  section: {
    gap: theme.spacing.md
  },
  sectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing.sm,
    justifyContent: "space-between"
  },
  sectionTitle: {
    ...theme.type.title,
    color: theme.colors.onCanvas,
    flexShrink: 1
  },
  disclosure: {
    gap: 0,
    padding: 0
  },
  disclosureHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.smd,
    minHeight: 56,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.smd
  },
  disclosureText: {
    flex: 1,
    gap: 2
  },
  disclosureTitle: theme.type.headline,
  disclosureSummary: theme.type.subhead,
  disclosureBody: {
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.md,
    paddingHorizontal: theme.spacing.md
  },
  surface: {
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    gap: theme.spacing.smd,
    padding: theme.spacing.md
  },
  notice: {
    borderCurve: "continuous",
    borderRadius: theme.radius.sm,
    gap: theme.spacing.smd,
    padding: theme.spacing.smd
  },
  noticeBody: {
    alignItems: "center",
    flexDirection: "row",
    gap: theme.spacing.sm
  },
  noticeText: {
    ...theme.type.label,
    flex: 1
  },
  retry: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: theme.radius.full,
    borderWidth: 2,
    flexDirection: "row",
    gap: theme.spacing.sm,
    minHeight: 44,
    paddingHorizontal: theme.spacing.md
  },
  retryText: {
    flex: 0
  }
}));
