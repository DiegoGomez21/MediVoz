import { ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "../../components/Button";
import { ProgressBar } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Section, Surface } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles, useTheme } from "../../theme";
import { currentTime, formatCount, formatToday, greeting, WEEK_DAYS } from "../../utils/format";
import { useRemindersViewModel } from "../reminders/useRemindersViewModel";

const STATUS_PENDING = "pending";
const STATUS_TAKEN = "taken";

function isPending(reminder) {
  return (reminder.today_status ?? STATUS_PENDING) === STATUS_PENDING;
}

function headline(reminders) {
  const pendingCount = reminders.filter(isPending).length;
  if (reminders.length === 0) {
    return "Hoy no tienes tomas programadas";
  }
  if (pendingCount === 0) {
    return "Completaste las tomas de hoy";
  }
  return pendingCount === 1 ? "Te queda 1 toma hoy" : `Te quedan ${pendingCount} tomas hoy`;
}

function NextDose({ reminder, isBusy, onTaken }) {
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
      <Button
        accessibilityLabel={`Confirmar toma de ${medicationName} a las ${reminder.time_of_day}`}
        disabled={isBusy}
        icon="checkmark"
        onPress={() => onTaken(reminder)}
        size="lg"
        title={isBusy ? "Confirmando..." : "Marcar tomada"}
        variant="inverse"
      />
    </View>
  );
}

function DoseCircle({ reminder, onPress }) {
  const theme = useTheme();
  const styles = useStyles();
  const medicationName = reminder.medication?.name ?? "Medicamento";
  const isTaken = reminder.today_status === STATUS_TAKEN;
  const isSkipped = !isTaken && !isPending(reminder);
  const state = isTaken ? ", tomada" : isSkipped ? ", omitida" : "";

  return (
    <PressableScale accessibilityLabel={`${medicationName} a las ${reminder.time_of_day}${state}. Abrir recordatorios`} accessibilityRole="button" contentStyle={styles.doseItem} onPress={onPress}>
      <View style={[styles.doseCircle, theme.surfaceBorder, isTaken ? styles.doseCircleTaken : null, isSkipped ? styles.doseCircleSkipped : null]}>
        {isTaken ? <Ionicons color={theme.colors.onInk} name="checkmark" size={28} /> : <Text style={styles.doseTime}>{reminder.time_of_day}</Text>}
      </View>
      <Text numberOfLines={1} style={styles.doseName}>{medicationName}</Text>
    </PressableScale>
  );
}

function AdherenceWeek({ adherence }) {
  const theme = useTheme();
  const styles = useStyles();
  const percent = adherence.rate === null ? null : Math.round(adherence.rate * 100);
  const snoozed = adherence.snoozed ? ` Pospusiste ${formatCount(adherence.snoozed, "alarma", "alarmas")}.` : "";

  return (
    <Surface style={styles.week}>
      <Text style={styles.weekSummary}>
        {percent === null ? "Aún no hay tomas registradas esta semana." : `Cumpliste ${adherence.taken} de ${formatCount(adherence.scheduled, "toma", "tomas")} (${percent} %).${snoozed}`}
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

function MedicationTile({ medication, onPress }) {
  const styles = useStyles();
  const theme = useTheme();
  const isLow = Boolean(medication.is_stock_low);

  return (
    <PressableScale accessibilityLabel={`${medication.name}, ${medication.dose_label}. Abrir medicamentos`} accessibilityRole="button" contentStyle={[styles.tile, theme.surfaceBorder, isLow ? styles.tileLow : null]} onPress={onPress}>
      <Text style={[styles.tileInitial, isLow ? styles.tileInitialLow : null]}>{medication.name.charAt(0).toUpperCase()}</Text>
      <View style={styles.tileText}>
        <Text numberOfLines={3} style={styles.tileName}>{medication.name}</Text>
        <Text numberOfLines={1} style={styles.tileDose}>{medication.dose_label}</Text>
      </View>
    </PressableScale>
  );
}

function ActionCard({ icon, title, accessibilityLabel, onPress }) {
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

export function HomeScreen({ onNavigate }) {
  const viewModel = useRemindersViewModel();
  const styles = useStyles();
  const { reminders, medications, adherence } = viewModel;
  const lowStock = medications.filter((medication) => medication.is_stock_low);
  const loggedCount = reminders.filter((reminder) => !isPending(reminder)).length;
  const nextReminder = reminders.find(isPending);
  // Si la carga falló no se sabe si hay tomas: no se afirma que el día está libre.
  const hasNoData = !viewModel.isLoading && !viewModel.hasLoaded;
  // Los accesos de inicio acompañan al usuario hasta que tiene su primer medicamento con recordatorio.
  const isSettingUp = !viewModel.isLoading && !hasNoData && (medications.length === 0 || viewModel.allReminders.length === 0);

  const handleTaken = async (reminder) => {
    try {
      await viewModel.confirmTaken(reminder.id);
      notifySuccess();
      showToast({
        message: `Toma de ${reminder.medication?.name ?? "medicamento"} registrada`,
        tone: "success",
        actionLabel: "Deshacer",
        onAction: () => viewModel.undoDose(reminder.id).catch(() => {})
      });
    } catch {
      // El ViewModel conserva el mensaje producido por la API.
    }
  };

  return (
    <Screen eyebrow={`${greeting()} · ${formatToday()}`} title={viewModel.isLoading ? "Cargando tu día..." : hasNoData ? "No pudimos cargar tu día" : headline(reminders)}>
      {viewModel.errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadReminders}>{viewModel.errorMessage}</Notice> : null}

      {reminders.length > 0 ? (
        <View style={styles.progress}>
          <ProgressBar accessibilityLabel="Tomas registradas hoy" value={loggedCount / reminders.length} />
          <Text style={styles.progressText}>{`${loggedCount} de ${formatCount(reminders.length, "toma registrada", "tomas registradas")}`}</Text>
        </View>
      ) : null}

      {nextReminder ? <NextDose isBusy={viewModel.busyReminderIds.includes(nextReminder.id)} onTaken={handleTaken} reminder={nextReminder} /> : null}

      {lowStock.length > 0 ? (
        <PressableScale accessibilityLabel={`Revisar inventario: ${lowStock.length} con stock bajo`} accessibilityRole="button" contentStyle={styles.lowStock} onPress={() => onNavigate("inventory")}>
          <Ionicons color={styles.lowStockText.color} name="alert-circle" size={26} />
          <Text style={styles.lowStockText}>{`${formatCount(lowStock.length, "medicamento", "medicamentos")} por agotarse`}</Text>
          <Ionicons color={styles.lowStockText.color} name="chevron-forward" size={22} />
        </PressableScale>
      ) : null}

      {reminders.length > 1 ? (
        <Section title="Tomas de hoy">
          <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
            {reminders.map((reminder) => <DoseCircle key={reminder.id} onPress={() => onNavigate("reminders")} reminder={reminder} />)}
          </ScrollView>
        </Section>
      ) : null}

      {adherence && adherence.scheduled > 0 ? (
        <Section title="Tu semana">
          <AdherenceWeek adherence={adherence} />
        </Section>
      ) : null}

      {medications.length > 0 ? (
        <Section title="Tus medicamentos">
          <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
            {medications.map((medication) => <MedicationTile key={medication.id} medication={medication} onPress={() => onNavigate("medications")} />)}
          </ScrollView>
        </Section>
      ) : null}

      {isSettingUp ? (
        <Section title="Empieza aquí">
          <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
            <ActionCard accessibilityLabel="Agregar un medicamento" icon="add-circle-outline" onPress={() => onNavigate("medications")} title="Agregar un medicamento" />
            <ActionCard accessibilityLabel="Programar un recordatorio" icon="alarm-outline" onPress={() => onNavigate("reminders")} title="Programar un recordatorio" />
            <ActionCard accessibilityLabel="Hablar con MediVoz" icon="mic-outline" onPress={() => onNavigate("voice")} title="Hablar con MediVoz" />
          </ScrollView>
        </Section>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  progress: { gap: theme.spacing.sm },
  progressText: theme.type.subhead,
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
  nextTime: { color: theme.colors.onInk, fontFamily: theme.fonts.display, fontSize: theme.font(48), letterSpacing: -1.5, lineHeight: theme.font(52) },
  nextText: { flex: 1, gap: 2, minWidth: 120 },
  nextName: { ...theme.type.headline, color: theme.colors.onInk },
  nextDetails: { ...theme.type.subhead, color: theme.colors.onInk },
  lowStock: {
    alignItems: "center",
    backgroundColor: theme.colors.coral,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    flexDirection: "row",
    gap: theme.spacing.smd,
    minHeight: 56,
    padding: theme.spacing.md
  },
  lowStockText: { ...theme.type.bodyStrong, color: theme.colors.onInk, flex: 1 },
  // Las filas horizontales llegan hasta el borde de la pantalla, como en la referencia.
  bleed: { marginHorizontal: -theme.spacing.mdl },
  row: { gap: theme.spacing.smd, paddingHorizontal: theme.spacing.mdl, paddingVertical: theme.spacing.xs },
  doseItem: { alignItems: "center", gap: theme.spacing.sm, width: 88 },
  doseCircle: {
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.full,
    boxShadow: theme.shadows.card,
    height: 76,
    justifyContent: "center",
    width: 76
  },
  doseCircleTaken: { backgroundColor: theme.colors.teal },
  doseCircleSkipped: { backgroundColor: theme.colors.surfaceMuted },
  doseTime: { color: theme.colors.ink, fontSize: 19, fontWeight: "800" },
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
  tileInitial: { color: theme.colors.teal, fontFamily: theme.fonts.display, fontSize: 44, lineHeight: 48 },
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
