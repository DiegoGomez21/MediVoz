import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { OfflineNotice } from "../../components/OfflineNotice";
import { PillArt } from "../../components/PillArt";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { isReadOnly, otherPersonOf, useProfile } from "../../profile/profileStore";
import { makeStyles, useTheme } from "../../theme";
import { formatToday, joinNames, leftText, unitOf } from "../../utils/format";
import { useCurrentTime } from "../../utils/useCurrentTime";
import { canSnooze, snoozeDose } from "../notifications/doseNotifications";
import { useRemindersViewModel } from "../reminders/useRemindersViewModel";
import { dayBox, isPending } from "./dayBox";
import { DayBox, WeekStrip } from "./HomeParts";

// `other` es el nombre de la persona atendida cuando quien mira es su cuidador o familiar.
function headline(reminders, other) {
  const pendingCount = reminders.filter(isPending).length;
  if (reminders.length === 0) {
    return other ? `${other} no tiene tomas hoy` : "Hoy no tienes tomas";
  }
  if (pendingCount === 0) {
    return other ? `${other} ya terminó las tomas de hoy` : "Ya terminaste las tomas de hoy";
  }
  if (other) {
    return pendingCount === 1 ? `A ${other} le queda 1 toma hoy` : `A ${other} le quedan ${pendingCount} tomas hoy`;
  }
  return pendingCount === 1 ? "Te queda 1 toma hoy" : `Te quedan ${pendingCount} tomas hoy`;
}

function lowStockText([first, ...rest]) {
  if (rest.length > 1) {
    return `Queda poco de ${rest.length + 1} medicinas`;
  }
  if (rest.length > 0) {
    return `Queda poco de ${joinNames([first.name, rest[0].name])}`;
  }
  return `${leftText(first.stock_quantity, unitOf(first))} de ${first.name}`;
}

/** Lo de hoy. `onOpenMedication(id)` abre una medicina, o la lista sin id; `onBack` vuelve a todas las personas del cuidador. */
export function HomeScreen({ onNavigate, onOpenMedication, onBack }) {
  const viewModel = useRemindersViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const now = useCurrentTime();
  const profile = useProfile();
  const other = otherPersonOf(profile);
  const readOnly = isReadOnly(profile);
  const { reminders, medications, adherence } = viewModel;
  const lowStock = medications.filter((medication) => medication.is_stock_low);
  // Si la carga falló no se sabe si hay tomas: no se afirma que el día está libre.
  const hasNoData = !viewModel.isLoading && !viewModel.hasLoaded;
  const isStarting = viewModel.hasLoaded && medications.length === 0;

  const run = async (action, doses, toast) => {
    try {
      await action(...doses.map((reminder) => reminder.id));
      notifySuccess();
      showToast(toast);
    } catch (error) {
      // El mensaje del ViewModel queda arriba: con varias tomas, lejos de donde la persona acaba de tocar.
      showToast({ message: `No se guardó. ${error.message}`, tone: "danger" });
    }
  };
  const undoLater = (doses) => ({ actionLabel: "Deshacer", onAction: () => viewModel.undoDose(...doses.map((reminder) => reminder.id)).catch(() => {}) });
  const plural = (doses, one, many) => (doses.length === 1 ? one : many);

  const take = (doses) => run(viewModel.confirmTaken, doses, { message: plural(doses, "Toma registrada", "Tomas registradas"), tone: "success", ...undoLater(doses) });
  const skip = (doses) => run(viewModel.skipDose, doses, { message: plural(doses, "Hoy no se toma", "Hoy no se toman"), ...undoLater(doses) });
  const undo = (reminder) => run(viewModel.undoDose, [reminder], { message: `${reminder.medication?.name ?? "La toma"} quedó pendiente` });

  const snooze = async (doses) => {
    const alerts = await Promise.all(doses.map((reminder) => snoozeDose(reminder).catch(() => false)));
    showToast({ message: alerts.every(Boolean) ? "Te aviso otra vez en 10 minutos" : "Activa los avisos de MediVoz en los ajustes del celular" });
  };

  return (
    <Screen
      backLabel="Todas las personas"
      eyebrow={formatToday()}
      onBack={onBack}
      title={viewModel.isLoading ? "Cargando..." : hasNoData ? "No pudimos cargar las tomas de hoy" : isStarting ? (other ? `Agrega las medicinas de ${other}` : "Empecemos con tus medicinas") : headline(reminders, other)}
    >
      {viewModel.errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadReminders}>{viewModel.errorMessage}</Notice> : null}
      <OfflineNotice />

      {readOnly ? (
        <PressableScale accessibilityLabel="Cambiar de persona" accessibilityRole="button" contentStyle={styles.person} onPress={() => onNavigate("people")}>
          <Ionicons color={theme.colors.brand} name="person-circle-outline" size={24} />
          <Text style={styles.personText}>{`Estás viendo a ${other}`}</Text>
          <Text style={styles.personAction}>Cambiar</Text>
        </PressableScale>
      ) : null}

      {adherence && adherence.scheduled > 0 ? <WeekStrip adherence={adherence} other={other} /> : null}

      {reminders.length > 0 ? (
        <DayBox
          box={dayBox(reminders, now)}
          busyIds={viewModel.busyReminderIds}
          now={now}
          onSkip={skip}
          onSnooze={canSnooze() ? snooze : null}
          onTaken={readOnly ? null : take}
          onUndo={readOnly ? null : undo}
          other={other}
        />
      ) : null}

      {isStarting && readOnly ? <Text style={[styles.text, styles.onCanvas]}>{`Todavía no hay medicinas de ${other}.`}</Text> : null}
      {isStarting && !readOnly ? (
        <View style={[styles.start, theme.surfaceBorder]}>
          <View style={styles.startArt}>
            <PillArt size={72} />
            <PillArt size={72} unit="cápsula" />
          </View>
          <Text style={styles.text}>Agrega la primera y MediVoz avisará a la hora de cada toma.</Text>
          <Button accessibilityLabel="Agregar una medicina" icon="add" onPress={() => onOpenMedication("new")} size="lg" title="Agregar una medicina" />
          <Button accessibilityLabel="Prefiero decirlo hablando" icon="mic-outline" onPress={() => onNavigate("voice")} title="Prefiero decirlo hablando" variant="secondary" />
        </View>
      ) : null}

      {viewModel.hasLoaded && !isStarting && reminders.length === 0 && !readOnly ? <Button accessibilityLabel="Ver las medicinas" onPress={() => onOpenMedication()} title="Ver las medicinas" variant="inverse" /> : null}

      <PressableScale accessibilityLabel={other ? `Salud de ${other}` : "¿Cómo te sientes hoy?"} accessibilityRole="button" contentStyle={[styles.health, theme.surfaceBorder]} onPress={() => onNavigate("health")}>
        <Ionicons color={theme.colors.brand} name="pulse" size={26} />
        <View style={styles.healthText}>
          <Text style={styles.healthTitle}>{other ? `Salud de ${other}` : "¿Cómo te sientes hoy?"}</Text>
          <Text style={styles.healthHint}>{readOnly ? "Síntomas y datos médicos" : "Anota síntomas y datos médicos"}</Text>
        </View>
        <Ionicons color={theme.colors.inkMuted} name="chevron-forward" size={22} />
      </PressableScale>

      {lowStock.length > 0 ? (
        <PressableScale
          accessibilityLabel={`${lowStockText(lowStock)}${readOnly ? "" : ". Ver"}`}
          accessibilityRole={readOnly ? "text" : "button"}
          contentStyle={styles.lowStock}
          onPress={readOnly ? undefined : () => onOpenMedication(lowStock.length === 1 ? lowStock[0].id : undefined)}
        >
          <Ionicons color={theme.colors.alert} name="alert-circle" size={24} />
          <Text style={styles.lowStockText}>{lowStockText(lowStock)}</Text>
          {readOnly ? null : <Ionicons color={theme.colors.alert} name="chevron-forward" size={22} />}
        </PressableScale>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  text: { ...theme.type.body, textAlign: "center" },
  onCanvas: { color: theme.colors.onCanvas },
  person: { alignItems: "center", backgroundColor: theme.colors.brandSoft, borderRadius: theme.radius.sm, flexDirection: "row", gap: theme.spacing.sm, minHeight: 52, paddingHorizontal: theme.spacing.md },
  personText: { ...theme.type.bodyStrong, color: theme.colors.brand, flex: 1 },
  personAction: { ...theme.type.bodyStrong, color: theme.colors.brand, textDecorationLine: "underline" },
  health: { alignItems: "center", backgroundColor: theme.colors.surface, borderCurve: "continuous", borderRadius: theme.radius.md, flexDirection: "row", gap: theme.spacing.smd, minHeight: 68, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
  healthText: { flex: 1, gap: 2 },
  healthTitle: theme.type.bodyStrong,
  healthHint: theme.type.subhead,
  start: { backgroundColor: theme.colors.surface, borderCurve: "continuous", borderRadius: theme.radius.lg, boxShadow: theme.shadows.card, gap: theme.spacing.md, padding: theme.spacing.mdl },
  startArt: { alignSelf: "center", backgroundColor: theme.colors.morning, borderRadius: theme.radius.md, flexDirection: "row", gap: theme.spacing.md, paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md },
  lowStock: { alignItems: "center", backgroundColor: theme.colors.alertSoft, borderColor: theme.isHighContrast ? theme.colors.alert : "transparent", borderCurve: "continuous", borderRadius: theme.radius.md, borderWidth: 2, flexDirection: "row", gap: theme.spacing.smd, minHeight: 60, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
  lowStockText: { ...theme.type.bodyStrong, color: theme.colors.alert, flex: 1 }
}));
