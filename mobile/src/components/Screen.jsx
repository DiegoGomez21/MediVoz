import { KeyboardAvoidingView, Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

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

export function Screen({ title, eyebrow, description, onBack, hideSettings, scrollRef, children }) {
  const styles = useStyles();
  const { openSettings } = useScreenActions();
  const showSettings = Boolean(openSettings) && !hideSettings;
  const isCompact = useWindowDimensions().width < COMPACT_WIDTH;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" ref={scrollRef} style={styles.scroll}>
        {onBack ? <IconButton accessibilityLabel="Volver" icon="arrow-back" onPress={onBack} /> : null}
        {title ? (
          <View style={styles.header}>
            <View style={styles.headerText}>
              {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
              <Text accessibilityRole="header" style={[styles.title, isCompact ? styles.titleCompact : null]}>{title}</Text>
              {description ? <Text style={styles.description}>{description}</Text> : null}
            </View>
            {showSettings ? <IconButton accessibilityLabel="Abrir ajustes" icon="settings-outline" onPress={openSettings} /> : null}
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

export function Surface({ children, style }) {
  const theme = useTheme();
  const styles = useStyles();

  return <View style={[styles.surface, theme.surfaceBorder, style]}>{children}</View>;
}

export function Notice({ tone = "danger", onRetry, children }) {
  const theme = useTheme();
  const styles = useStyles();
  const isDanger = tone === "danger";
  const color = isDanger ? theme.colors.coral : theme.colors.teal;

  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: isDanger ? theme.colors.coralSoft : theme.colors.tealSoft }]}>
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
    gap: theme.spacing.xl,
    maxWidth: CONTENT_MAX_WIDTH,
    paddingBottom: TAB_BAR_CLEARANCE,
    paddingHorizontal: theme.spacing.mdl,
    paddingTop: theme.spacing.md,
    width: "100%"
  },
  header: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: theme.spacing.smd
  },
  headerText: {
    flex: 1,
    gap: theme.spacing.sm
  },
  eyebrow: theme.type.subhead,
  title: theme.type.display,
  titleCompact: { fontSize: theme.headingFont(31), lineHeight: theme.headingFont(35) },
  description: theme.type.subhead,
  iconButton: {
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.full,
    boxShadow: theme.shadows.card,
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
    flexShrink: 1
  },
  surface: {
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    boxShadow: theme.shadows.card,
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
