import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { PillArt } from "../../components/PillArt";
import { PressableScale } from "../../components/PressableScale";
import { makeStyles, useTheme } from "../../theme";
import { formatClock, formatCount, formatTime, formatUnits, joinNames, kindOf, unitOf, WEEK_DAYS } from "../../utils/format";
import { isEarly, isLate, momentPalette } from "../../utils/moments";

const nameOf = (reminder) => reminder.medication?.name ?? "Medicina";
const namesOf = (reminders) => joinNames(reminders.map(nameOf));

// Toma ya registrada: la tapa cerrada. "Corregir" la vuelve a dejar pendiente.
function DoneDose({ reminder, isBusy, onUndo }) {
  const theme = useTheme();
  const styles = useStyles();
  const isTaken = reminder.today_status === "taken";
  const time = reminder.today_logged_at ? formatClock(reminder.today_logged_at) : "";

  return (
    <View style={styles.closed}>
      <View style={[styles.closedMark, isTaken ? null : styles.closedMarkSkipped]}>
        <Ionicons color={theme.colors.onInk} name={isTaken ? "checkmark" : "remove"} size={22} />
      </View>
      <View style={styles.closedText}>
        <Text style={styles.closedName}>{nameOf(reminder)}</Text>
        <Text style={styles.closedDetails}>{isTaken ? `Tomada${time ? ` a las ${time}` : ""}` : "Hoy no se toma"}</Text>
      </View>
      {onUndo ? (
        <PressableScale accessibilityLabel={`Corregir la toma de ${nameOf(reminder)}`} accessibilityRole="button" contentStyle={styles.fix} disabled={isBusy} onPress={() => onUndo(reminder)}>
          <Text style={styles.fixText}>Corregir</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

function OpenDoses({ moment, group, now, other, isBusy, onTaken, onSkip, onSnooze }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = momentPalette(moment.key, theme.colors);
  const color = { color: palette.foreground };
  const { reminders, time } = group;
  const names = namesOf(reminders);
  const la = reminders.length > 1 ? "las" : "la";
  const late = isLate(time, now);
  const early = isEarly(time, now);
  const takenText = early ? `${la === "la" ? "La" : "Las"} ${other ? "tomó" : "tomé"} antes de la hora` : other ? `Ya se ${la} tomó` : `Ya me ${la} tomé`;
  // El botón principal contrasta con el color del compartimiento; el de una toma que aún no llega no llama la atención.
  const strong = moment.key === "night" ? { background: theme.colors.onInk, foreground: theme.colors.night } : { background: theme.colors.ink, foreground: theme.colors.onInk };
  const soft = { background: palette.soft, foreground: palette.foreground };

  return (
    <View style={[styles.open, theme.surfaceBorder, { backgroundColor: palette.background }]}>
      <View style={styles.openHeader}>
        <Ionicons color={palette.foreground} name={moment.icon} size={24} />
        <Text style={[styles.openMoment, color]}>{moment.label}</Text>
        <Text style={[styles.openTime, color]}>{formatTime(time)}</Text>
      </View>
      {late ? (
        <View style={styles.late}>
          <Ionicons color={theme.colors.alert} name="time" size={18} />
          <Text style={styles.lateText}>Toma atrasada</Text>
        </View>
      ) : null}
      {reminders.map((reminder) => (
        <View key={reminder.id} style={styles.dose}>
          <View style={styles.doseText}>
            <Text style={[styles.doseName, color]}>{nameOf(reminder)}</Text>
            <Text style={[styles.doseAmount, color]}>{`${other ? "Le toca" : "Toma"} ${formatUnits(reminder.dose_quantity ?? 1, unitOf(reminder.medication))}`}</Text>
            {reminder.medication?.dose_label ? <Text style={[styles.doseDetails, color]}>{reminder.medication.dose_label}</Text> : null}
            {reminder.instructions ? <Text style={[styles.doseDetails, color]}>{reminder.instructions}</Text> : null}
          </View>
          <PillArt size={64} unit={kindOf(reminder.medication)} />
        </View>
      ))}
      {onTaken ? (
        <View style={styles.actions}>
          <Button
            accessibilityLabel={`Registrar la toma de ${names}, ${formatTime(time)}`}
            disabled={isBusy}
            icon="checkmark"
            onPress={() => onTaken(reminders)}
            palette={early ? soft : strong}
            size={early ? undefined : "lg"}
            title={isBusy ? "Guardando..." : takenText}
          />
          <View style={styles.row}>
            {onSnooze && time <= now ? <Button accessibilityLabel={`Avisar en 10 minutos: ${names}`} disabled={isBusy} onPress={() => onSnooze(reminders)} palette={soft} style={styles.rowItem} title="En 10 minutos" /> : null}
            <Button accessibilityLabel={`Hoy no se toma: ${names}`} disabled={isBusy} onPress={() => onSkip(reminders)} palette={soft} style={styles.rowItem} title={other ? `No ${la} toma hoy` : `No ${la} tomo hoy`} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function LaterDoses({ moment, group }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = momentPalette(moment.key, theme.colors);
  const color = { color: palette.foreground };

  return (
    <View accessible style={[styles.later, theme.surfaceBorder, { backgroundColor: palette.background }]}>
      <Ionicons color={palette.foreground} name={moment.icon} size={24} />
      <View style={styles.laterText}>
        <Text style={[styles.laterMoment, color]}>{moment.label}</Text>
        <Text style={[styles.laterNames, color]}>{namesOf(group.reminders)}</Text>
      </View>
      <Text style={[styles.openTime, color]}>{formatTime(group.time)}</Text>
    </View>
  );
}

/** El pastillero del día. Sin `onTaken` (familiar) solo se mira. */
export function DayBox({ box, now, other, busyIds, onTaken, onSkip, onSnooze, onUndo }) {
  const theme = useTheme();
  const styles = useStyles();
  const isBusy = (reminders) => reminders.some((reminder) => busyIds.includes(reminder.id));

  return (
    <View style={[styles.box, theme.surfaceBorder]}>
      {box.filter((moment) => !moment.isEmpty).map((moment) => (
        <View key={moment.key} style={styles.compartment}>
          {moment.done.map((reminder) => <DoneDose isBusy={isBusy([reminder])} key={reminder.id} onUndo={onUndo} reminder={reminder} />)}
          {moment.open.map((group) => (
            <OpenDoses group={group} isBusy={isBusy(group.reminders)} key={group.time} moment={moment} now={now} onSkip={onSkip} onSnooze={onSnooze} onTaken={onTaken} other={other} />
          ))}
          {moment.later.map((group) => <LaterDoses group={group} key={group.time} moment={moment} />)}
        </View>
      ))}
    </View>
  );
}

/** Los últimos siete días como tapas: cerrada si se tomó todo. */
export function WeekStrip({ adherence, other }) {
  const theme = useTheme();
  const styles = useStyles();
  const snoozed = adherence.snoozed ? ` ${other ? "Pospuso" : "Pospusiste"} ${formatCount(adherence.snoozed, "alarma", "alarmas")}.` : "";

  return (
    <View style={styles.weekBlock}>
      <View style={styles.week}>
        {adherence.days.map((day, index) => {
          const weekday = WEEK_DAYS[(new Date(`${day.date}T12:00:00`).getDay() + 6) % 7];
          const isToday = index === adherence.days.length - 1;
          const isComplete = day.scheduled > 0 && day.taken === day.scheduled;
          const hasMissed = day.missed > 0 && !isToday;
          const summary = day.scheduled === 0 ? "sin tomas" : `${day.taken} de ${day.scheduled} tomadas`;
          return (
            <View accessibilityLabel={`${isToday ? "Hoy" : weekday.name}: ${summary}`} accessible key={day.date} style={styles.weekDay}>
              <Text style={[styles.weekLabel, isToday ? styles.weekLabelToday : null]}>{weekday.short}</Text>
              <View style={[styles.lid, isComplete ? styles.lidComplete : null, hasMissed ? styles.lidMissed : null, isToday ? styles.lidToday : null]}>
                {isComplete ? <Ionicons color={theme.colors.brand} name="checkmark" size={20} /> : null}
                {!isComplete && day.scheduled > 0 ? <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.lidText, hasMissed ? styles.lidTextMissed : null]}>{`${day.taken}/${day.scheduled}`}</Text> : null}
              </View>
            </View>
          );
        })}
      </View>
      <Text style={styles.weekSummary}>{`En estos 7 días: ${adherence.taken} de ${formatCount(adherence.scheduled, "toma", "tomas")}.${snoozed}`}</Text>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  box: { backgroundColor: theme.colors.surface, borderCurve: "continuous", borderRadius: theme.radius.lg, boxShadow: theme.shadows.card, gap: 10, padding: 10 },
  compartment: { gap: 10 },
  closed: { alignItems: "center", backgroundColor: theme.colors.brandSoft, borderRadius: theme.radius.md, flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.smd, minHeight: 64, paddingHorizontal: 14, paddingVertical: 10 },
  closedMark: { alignItems: "center", backgroundColor: theme.colors.brand, borderRadius: 12, height: 38, justifyContent: "center", width: 38 },
  closedMarkSkipped: { backgroundColor: theme.colors.inkMuted },
  // Con letra muy grande lo que acompaña al nombre baja de línea en vez de partirlo.
  closedText: { flexBasis: theme.font(100), flexGrow: 1, flexShrink: 1 },
  closedName: theme.type.bodyStrong,
  closedDetails: { ...theme.type.subhead, color: theme.colors.ink },
  fix: { justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.sm },
  fixText: { ...theme.type.label, color: theme.colors.brand, textDecorationLine: "underline" },
  open: { borderCurve: "continuous", borderRadius: theme.radius.md, gap: theme.spacing.smd, padding: theme.spacing.md },
  openHeader: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  openMoment: { ...theme.type.bodyStrong, flex: 1 },
  openTime: theme.type.bodyStrong,
  late: { alignItems: "center", alignSelf: "flex-start", backgroundColor: theme.colors.alertSoft, borderRadius: theme.radius.full, flexDirection: "row", gap: theme.spacing.xs, paddingHorizontal: theme.spacing.smd, paddingVertical: 6 },
  lateText: { ...theme.type.label, color: theme.colors.alert },
  dose: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.smd },
  doseName: { ...theme.type.display, fontSize: theme.headingFont(27), lineHeight: theme.headingFont(32) },
  doseAmount: theme.type.bodyStrong,
  doseDetails: theme.type.body,
  actions: { gap: 10, marginTop: theme.spacing.xs },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  rowItem: { flexBasis: 130, flexGrow: 1 },
  doseText: { flexBasis: theme.headingFont(150), flexGrow: 1, flexShrink: 1 },
  laterText: { flexBasis: theme.font(100), flexGrow: 1, flexShrink: 1 },
  later: { alignItems: "center", borderCurve: "continuous", borderRadius: theme.radius.md, flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.smd, minHeight: 68, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
  laterMoment: theme.type.bodyStrong,
  laterNames: theme.type.subhead,
  weekBlock: { gap: theme.spacing.sm },
  week: { flexDirection: "row", gap: 6 },
  weekDay: { alignItems: "center", flex: 1, gap: 6 },
  weekLabel: { ...theme.type.caption, color: theme.colors.onCanvasMuted },
  weekLabelToday: { color: theme.colors.canvasAccent, fontFamily: theme.fonts.bold },
  lid: { alignItems: "center", backgroundColor: theme.colors.surface, borderColor: theme.isHighContrast ? theme.colors.ink : "transparent", borderCurve: "continuous", borderRadius: 14, borderWidth: 2, height: 44, justifyContent: "center", width: "100%" },
  lidComplete: { backgroundColor: theme.colors.brandSoft },
  lidMissed: { backgroundColor: theme.colors.alertSoft },
  lidToday: { borderColor: theme.colors.canvasAccent },
  lidText: { color: theme.colors.ink, fontFamily: theme.fonts.bold, fontSize: 15 },
  lidTextMissed: { color: theme.colors.alert },
  weekSummary: { ...theme.type.subhead, color: theme.colors.onCanvasMuted }
}));
