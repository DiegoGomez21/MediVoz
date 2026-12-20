import { ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ProgressBar } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Section } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { isReadOnly, otherPersonOf, useProfile } from "../../profile/profileStore";
import { makeStyles } from "../../theme";
import { formatCount, formatToday, greeting } from "../../utils/format";
import { useRemindersViewModel } from "../reminders/useRemindersViewModel";
import { ActionCard, AdherenceWeek, DoseCircle, isPending, MedicationTile, NextDose } from "./HomeParts";

// `other` es el nombre de la persona atendida cuando quien mira es su cuidador o familiar.
function headline(reminders, other) {
  const pendingCount = reminders.filter(isPending).length;
  if (reminders.length === 0) {
    return other ? `${other} no tiene tomas programadas hoy` : "Hoy no tienes tomas programadas";
  }
  if (pendingCount === 0) {
    return other ? `${other} completó las tomas de hoy` : "Completaste las tomas de hoy";
  }
  if (other) {
    return pendingCount === 1 ? `A ${other} le queda 1 toma hoy` : `A ${other} le quedan ${pendingCount} tomas hoy`;
  }
  return pendingCount === 1 ? "Te queda 1 toma hoy" : `Te quedan ${pendingCount} tomas hoy`;
}

export function HomeScreen({ onNavigate }) {
  const viewModel = useRemindersViewModel();
  const styles = useStyles();
  const profile = useProfile();
  const other = otherPersonOf(profile);
  const readOnly = isReadOnly(profile);
  // El familiar mira sin entrar a las pantallas donde se cambian los datos.
  const open = (section) => (readOnly ? undefined : () => onNavigate(section));
  const { reminders, medications, adherence } = viewModel;
  const lowStock = medications.filter((medication) => medication.is_stock_low);
  const loggedCount = reminders.filter((reminder) => !isPending(reminder)).length;
  const nextReminder = reminders.find(isPending);
  // Si la carga falló no se sabe si hay tomas: no se afirma que el día está libre.
  const hasNoData = !viewModel.isLoading && !viewModel.hasLoaded;
  // Los accesos de inicio acompañan al usuario hasta que tiene su primer medicamento con recordatorio.
  const isSettingUp = !readOnly && !viewModel.isLoading && !hasNoData && (medications.length === 0 || viewModel.allReminders.length === 0);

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
    <Screen eyebrow={`${greeting()} · ${formatToday()}`} title={viewModel.isLoading ? "Cargando..." : hasNoData ? "No pudimos cargar las tomas de hoy" : headline(reminders, other)}>
      {other ? (
        <PressableScale accessibilityLabel="Cambiar de persona" accessibilityRole="button" contentStyle={styles.person} onPress={() => onNavigate("people")}>
          <Ionicons color={styles.personText.color} name="person-circle-outline" size={24} />
          <Text style={styles.personText}>{`Estás viendo a ${other}`}</Text>
          <Text style={styles.personAction}>Cambiar</Text>
        </PressableScale>
      ) : null}
      {viewModel.errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadReminders}>{viewModel.errorMessage}</Notice> : null}

      {reminders.length > 0 ? (
        <View style={styles.progress}>
          <ProgressBar accessibilityLabel="Tomas registradas hoy" value={loggedCount / reminders.length} />
          <Text style={styles.progressText}>{`${loggedCount} de ${formatCount(reminders.length, "toma registrada", "tomas registradas")}`}</Text>
        </View>
      ) : null}

      {nextReminder ? <NextDose isBusy={viewModel.busyReminderIds.includes(nextReminder.id)} onTaken={readOnly ? null : handleTaken} reminder={nextReminder} /> : null}

      {lowStock.length > 0 ? (
        <PressableScale accessibilityLabel={`${lowStock.length} por agotarse. Ver lo que queda`} accessibilityRole="button" contentStyle={styles.lowStock} onPress={open("inventory")}>
          <Ionicons color={styles.lowStockText.color} name="alert-circle" size={26} />
          <Text style={styles.lowStockText}>{`${formatCount(lowStock.length, "medicamento", "medicamentos")} por agotarse`}</Text>
          {readOnly ? null : <Ionicons color={styles.lowStockText.color} name="chevron-forward" size={22} />}
        </PressableScale>
      ) : null}

      {reminders.length > 1 ? (
        <Section title="Tomas de hoy">
          <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
            {reminders.map((reminder) => <DoseCircle key={reminder.id} onPress={open("reminders")} reminder={reminder} />)}
          </ScrollView>
        </Section>
      ) : null}

      {adherence && adherence.scheduled > 0 ? (
        <Section title={other ? "Su semana" : "Tu semana"}>
          <AdherenceWeek adherence={adherence} other={other} />
        </Section>
      ) : null}

      {medications.length > 0 ? (
        <Section title={other ? "Sus medicamentos" : "Tus medicamentos"}>
          <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
            {medications.map((medication) => <MedicationTile key={medication.id} medication={medication} onPress={open("medications")} />)}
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
  person: {
    alignItems: "center",
    backgroundColor: theme.colors.tealSoft,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    flexDirection: "row",
    gap: theme.spacing.sm,
    minHeight: 48,
    paddingHorizontal: theme.spacing.md
  },
  personText: { ...theme.type.bodyStrong, color: theme.colors.teal, flex: 1 },
  personAction: { ...theme.type.bodyStrong, color: theme.colors.teal, textDecorationLine: "underline" },
  progress: { gap: theme.spacing.sm },
  progressText: theme.type.subhead,
  lowStock: {
    alignItems: "center",
    backgroundColor: theme.colors.coral,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    flexDirection: "row",
    gap: theme.spacing.smd,
    minHeight: 50,
    padding: theme.spacing.md
  },
  lowStockText: { ...theme.type.bodyStrong, color: theme.colors.onInk, flex: 1 },
  // Las filas horizontales llegan hasta el borde de la pantalla, como en la referencia.
  bleed: { marginHorizontal: -theme.spacing.mdl },
  row: { gap: theme.spacing.smd, paddingHorizontal: theme.spacing.mdl, paddingVertical: theme.spacing.xs }
}));
