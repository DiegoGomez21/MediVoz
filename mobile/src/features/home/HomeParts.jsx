import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "../../components/Button";
import { PressableScale } from "../../components/PressableScale";
import { Surface } from "../../components/Screen";
import { makeStyles, useTheme } from "../../theme";
import { currentTime, formatCount, WEEK_DAYS } from "../../utils/format";

const STATUS_PENDING = "pending";
const STATUS_TAKEN = "taken";

export function isPending(reminder) {
  return (reminder.today_status ?? STATUS_PENDING) === STATUS_PENDING;
}

export function NextDose({ reminder, isBusy, onTaken }) {
  const theme = useTheme();
  const styles = useStyles();
  const medicationName = reminder.medication?.name ?? "Medicamento";
  const isOverdue = reminder.time_of_day < currentTime();

  return (
    <View style={styles.nextDose}>
      <View style={styles.nextLabel}>
        <Ionicons color={theme.colors.onInk} name={isOverdue ? "time" : "alarm-outline"} size={20} />
        <Text style={styles.nextLabelText}>{isOverdue ? "Toma atrasada" : "Próxima toma"}</Text>
      </View>
      <View style={styles.nextBody}>
        <Text style={styles.nextTime}>{reminder.time_of_day}</Text>
        <View style={styles.nextText}>
          <Text style={styles.nextName}>{medicationName}</Text>
          <Text style={styles.nextDetails}>{reminder.medication?.dose_label ?? ""}</Text>
        </View>
      </View>
      {reminder.instructions ? <Text style={styles.nextDetails}>{reminder.instructions}</Text> : null}
      {onTaken ? <Button
        accessibilityLabel={`Confirmar toma de ${medicationName} a las ${reminder.time_of_day}`}
        disabled={isBusy}
        icon="checkmark"
        onPress={() => onTaken(reminder)}
        size="lg"
        title={isBusy ? "Confirmando..." : "Marcar tomada"}
        variant="inverse"
      /> : null}
    </View>
  );
}

export function DoseCircle({ reminder, onPress }) {
  const theme = useTheme();
  const styles = useStyles();
  const medicationName = reminder.medication?.name ?? "Medicamento";
  const isTaken = reminder.today_status === STATUS_TAKEN;
  const isSkipped = !isTaken && !isPending(reminder);
  const state = isTaken ? ", tomada" : isSkipped ? ", omitida" : "";

  return (
    <PressableScale accessibilityLabel={`${medicationName} a las ${reminder.time_of_day}${state}${onPress ? ". Abrir recordatorios" : ""}`} accessibilityRole={onPress ? "button" : "text"} contentStyle={styles.doseItem} onPress={onPress}>
      <View style={[styles.doseCircle, theme.surfaceBorder, isTaken ? styles.doseCircleTaken : null, isSkipped ? styles.doseCircleSkipped : null]}>
        {isTaken ? <Ionicons color={theme.colors.onInk} name="checkmark" size={28} /> : <Text style={styles.doseTime}>{reminder.time_of_day}</Text>}
      </View>
      <Text numberOfLines={1} style={styles.doseName}>{medicationName}</Text>
    </PressableScale>
  );
}

export function AdherenceWeek({ adherence, other }) {
  const theme = useTheme();
  const styles = useStyles();
  const percent = adherence.rate === null ? null : Math.round(adherence.rate * 100);
  const snoozed = adherence.snoozed ? ` ${other ? "Pospuso" : "Pospusiste"} ${formatCount(adherence.snoozed, "alarma", "alarmas")}.` : "";

  return (
    <Surface style={styles.week}>
      <Text style={styles.weekSummary}>
        {percent === null ? "Aún no hay tomas registradas esta semana." : `${other ? "Cumplió" : "Cumpliste"} ${adherence.taken} de ${formatCount(adherence.scheduled, "toma", "tomas")} (${percent} %).${snoozed}`}
      </Text>
      <View style={styles.weekDays}>
        {adherence.days.map((day) => {
          const weekday = WEEK_DAYS[(new Date(`${day.date}T12:00:00`).getDay() + 6) % 7];
          const isComplete = day.scheduled > 0 && day.taken === day.scheduled;
          const hasMissed = day.missed > 0;
          const summary = day.scheduled === 0 ? "sin tomas" : `${day.taken} de ${day.scheduled} tomadas`;
          return (
            <View accessibilityLabel={`${weekday.name}: ${summary}`} accessible key={day.date} style={styles.weekDay}>
              <View style={[styles.weekMark, isComplete ? styles.weekMarkComplete : null, hasMissed ? styles.weekMarkMissed : null]}>
                {isComplete ? <Ionicons color={theme.colors.onInk} name="checkmark" size={18} /> : null}
                {!isComplete && day.scheduled > 0 ? <Text style={[styles.weekCount, hasMissed ? styles.weekCountMissed : null]}>{`${day.taken}/${day.scheduled}`}</Text> : null}
              </View>
              <Text style={styles.weekLabel}>{weekday.short}</Text>
            </View>
          );
        })}
      </View>
    </Surface>
  );
}

export function MedicationTile({ medication, onPress }) {
  const styles = useStyles();
  const theme = useTheme();
  const isLow = Boolean(medication.is_stock_low);

  return (
    <PressableScale accessibilityLabel={`${medication.name}, ${medication.dose_label}${onPress ? ". Abrir medicamentos" : ""}`} accessibilityRole={onPress ? "button" : "text"} contentStyle={[styles.tile, theme.surfaceBorder, isLow ? styles.tileLow : null]} onPress={onPress}>
      <Text style={[styles.tileInitial, isLow ? styles.tileInitialLow : null]}>{medication.name.charAt(0).toUpperCase()}</Text>
      <View style={styles.tileText}>
        <Text numberOfLines={3} style={styles.tileName}>{medication.name}</Text>
        <Text numberOfLines={1} style={styles.tileDose}>{medication.dose_label}</Text>
      </View>
    </PressableScale>
  );
}

export function ActionCard({ icon, title, accessibilityLabel, onPress }) {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <PressableScale accessibilityLabel={accessibilityLabel} accessibilityRole="button" contentStyle={[styles.action, theme.surfaceBorder]} onPress={onPress}>
      <View style={styles.actionIcon}>
        <Ionicons color={theme.colors.ink} name={icon} size={24} />
      </View>
      <Text style={styles.actionTitle}>{title}</Text>
    </PressableScale>
  );
}

const useStyles = makeStyles((theme) => ({
  nextDose: {
    backgroundColor: theme.colors.ink,
    borderCurve: "continuous",
    borderRadius: theme.radius.lg,
    boxShadow: theme.shadows.raised,
    gap: theme.spacing.md,
    padding: theme.spacing.mdl
  },
  nextLabel: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  nextLabelText: { ...theme.type.label, color: theme.colors.onInk },
  nextBody: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md },
  nextTime: { color: theme.colors.onInk, fontFamily: theme.fonts.display, fontSize: theme.font(38), letterSpacing: -1.2, lineHeight: theme.font(52) },
  nextText: { flex: 1, gap: 2, minWidth: 120 },
  nextName: { ...theme.type.headline, color: theme.colors.onInk },
  nextDetails: { ...theme.type.subhead, color: theme.colors.onInk },
  doseItem: { alignItems: "center", gap: theme.spacing.sm, width: 92 },
  doseCircle: {
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.full,
    boxShadow: theme.shadows.card,
    height: 60,
    justifyContent: "center",
    width: 60
  },
  doseCircleTaken: { backgroundColor: theme.colors.teal },
  doseCircleSkipped: { backgroundColor: theme.colors.surfaceMuted },
  doseTime: { color: theme.colors.ink, fontSize: 16, fontWeight: "800" },
  doseName: { ...theme.type.caption, maxWidth: 88, textAlign: "center" },
  week: { gap: theme.spacing.md, padding: theme.spacing.mdl },
  weekSummary: theme.type.body,
  weekDays: { flexDirection: "row", justifyContent: "space-between" },
  weekDay: { alignItems: "center", flex: 1, gap: theme.spacing.xs },
  weekMark: {
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderRadius: theme.radius.full,
    borderWidth: 1,
    height: 36,
    justifyContent: "center",
    width: 36
  },
  weekMarkComplete: { backgroundColor: theme.colors.teal },
  weekMarkMissed: { backgroundColor: theme.colors.coralSoft },
  weekCount: { color: theme.colors.ink, fontSize: 12, fontWeight: "700" },
  weekCountMissed: { color: theme.colors.coral },
  weekLabel: theme.type.caption,
  tile: {
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    boxShadow: theme.shadows.card,
    gap: theme.spacing.md,
    justifyContent: "space-between",
    minHeight: 156,
    padding: theme.spacing.md,
    width: 156
  },
  tileLow: { backgroundColor: theme.colors.coralSoft },
  tileInitial: { color: theme.colors.teal, fontFamily: theme.fonts.display, fontSize: 34, lineHeight: 38 },
  tileInitialLow: { color: theme.colors.coral },
  tileText: { gap: 2 },
  tileName: theme.type.headline,
  tileDose: theme.type.subhead,
  action: {
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    boxShadow: theme.shadows.card,
    gap: theme.spacing.lg,
    justifyContent: "space-between",
    minHeight: 156,
    padding: theme.spacing.md,
    width: 164
  },
  actionIcon: {
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.full,
    height: 44,
    justifyContent: "center",
    width: 44
  },
  actionTitle: theme.type.bodyStrong
}));
