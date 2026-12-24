import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { OfflineNotice } from "../../components/OfflineNotice";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles, useTheme } from "../../theme";
import { formatTime, formatToday, joinNames } from "../../utils/format";
import { isLate, momentPalette } from "../../utils/moments";
import { useCurrentTime } from "../../utils/useCurrentTime";
import { dayBox, isPending } from "./dayBox";
import { useCaregiverViewModel } from "./useCaregiverViewModel";

const lateDoses = (person, now) => person.reminders.filter((reminder) => isPending(reminder) && isLate(reminder.time_of_day, now));

// El propio cuidador también puede estar en la lista.
const isOwn = (person) => person.role === "patient";

function headline(people, now) {
  const late = people.filter((person) => lateDoses(person, now).length > 0);
  if (late.length === 0) {
    return people.some((person) => person.reminders.some(isPending)) ? "Todo va bien por ahora" : "No quedan tomas por hoy";
  }
  if (late.length > 2) {
    return `${late.length} personas tienen tomas atrasadas`;
  }
  if (late.length > 1) {
    return `${joinNames(late.map((person) => person.name))} tienen tomas atrasadas`;
  }
  const count = lateDoses(late[0], now).length;
  return `${isOwn(late[0]) ? "Tienes" : `${late[0].name} tiene`} ${count === 1 ? "una toma atrasada" : `${count} tomas atrasadas`}`;
}

function MiniSlot({ slot }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = momentPalette(slot.key, theme.colors);
  const isDone = !slot.isEmpty && slot.open.length + slot.later.length === 0;
  const background = slot.isEmpty ? theme.colors.surfaceMuted : isDone ? theme.colors.brandSoft : palette.background;
  const color = slot.isEmpty ? theme.colors.inkMuted : isDone ? theme.colors.brand : palette.foreground;

  return (
    <View accessibilityLabel={`${slot.label}: ${slot.isEmpty ? "sin tomas" : isDone ? "listo" : "pendiente"}`} accessible style={[styles.slot, theme.surfaceBorder, { backgroundColor: background }]}>
      <Ionicons color={color} name={isDone ? "checkmark" : slot.icon} size={22} />
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.slotText, { color }]}>{slot.label}</Text>
    </View>
  );
}

function PersonCard({ person, now, isBusy, onTaken, onOpen }) {
  const theme = useTheme();
  const styles = useStyles();
  const late = lateDoses(person, now);
  const next = person.reminders.filter(isPending).sort((first, second) => first.time_of_day.localeCompare(second.time_of_day))[0];
  const names = joinNames(late.map((reminder) => reminder.medication.name));
  const status = late.length > 0
    ? `Falta ${joinNames(late.map((reminder) => reminder.medication.name), late.length > 3 ? 2 : 3)}, ${formatTime(late[0].time_of_day)}`
    : next
      ? `Sigue ${next.medication.name}, ${formatTime(next.time_of_day)}`
      : person.reminders.length > 0 ? `Ya ${isOwn(person) ? "terminaste" : "terminó"} las tomas de hoy` : `Hoy no ${isOwn(person) ? "tienes" : "tiene"} tomas`;

  return (
    <View style={[styles.card, theme.surfaceBorder]}>
      <PressableScale accessibilityLabel={`Ver el día de ${person.name}`} accessibilityRole="button" contentStyle={styles.cardHeader} onPress={() => onOpen(person)}>
        <View style={[styles.initial, late.length > 0 ? styles.initialLate : null]}>
          <Text style={[styles.initialText, late.length > 0 ? styles.lateText : null]}>{person.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name}>{isOwn(person) ? `${person.name} (tú)` : person.name}</Text>
          <Text style={[styles.status, late.length > 0 ? styles.lateText : null]}>{status}</Text>
        </View>
        <Ionicons color={theme.colors.inkMuted} name="chevron-forward" size={24} />
      </PressableScale>
      <View style={styles.slots}>
        {dayBox(person.reminders, now).map((slot) => <MiniSlot key={slot.key} slot={slot} />)}
      </View>
      {late.length > 0 && person.role !== "family" ? (
        <Button
          accessibilityLabel={`Registrar la toma de ${person.name}: ${names}`}
          disabled={isBusy}
          icon="checkmark"
          onPress={() => onTaken(person, late)}
          size="lg"
          title={isBusy ? "Guardando..." : late.length > 3 ? `Ya ${isOwn(person) ? "me tomé" : "se tomó"} las ${late.length}` : `Ya ${isOwn(person) ? "me" : "se"} ${late.length > 1 ? "las" : "la"} ${isOwn(person) ? "tomé" : "tomó"}`}
        />
      ) : null}
    </View>
  );
}

/** Inicio del cuidador: todas las personas que cuida y a quién le falta algo. */
export function CaregiverScreen({ onOpenPerson, onAddPerson, onStartOwnHealth }) {
  const viewModel = useCaregiverViewModel();
  const styles = useStyles();
  const now = useCurrentTime();
  const { people } = viewModel;

  const take = async (person, doses) => {
    try {
      await viewModel.confirmTaken(person, doses);
      notifySuccess();
      showToast({
        message: `Toma de ${person.name} registrada`,
        tone: "success",
        actionLabel: "Deshacer",
        onAction: () => viewModel.undoTaken(person, doses).catch(() => {})
      });
    } catch (error) {
      showToast({ message: `No se guardó. ${error.message}`, tone: "danger" });
    }
  };

  return (
    <Screen eyebrow={formatToday()} title={people ? headline(people, now) : viewModel.errorMessage ? "No pudimos cargar las tomas de hoy" : "Cargando..."}>
      {viewModel.errorMessage ? <Notice onRetry={viewModel.load}>{viewModel.errorMessage}</Notice> : null}
      <OfflineNotice />
      {(people ?? []).map((person) => <PersonCard isBusy={viewModel.busyPersonId === person.id} key={person.id} now={now} onOpen={onOpenPerson} onTaken={take} person={person} />)}
      {people ? <Button accessibilityLabel="Agregar otra persona" icon="person-add-outline" onPress={onAddPerson} style={styles.add} title="Agregar otra persona" variant="inverse" /> : null}
      {people && !people.some(isOwn) ? <Button accessibilityLabel="Llevar mi propia salud" icon="pulse" onPress={onStartOwnHealth} title="Llevar mi propia salud" variant="inverse" /> : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1 },
  card: { backgroundColor: theme.colors.surface, borderCurve: "continuous", borderRadius: theme.radius.lg, boxShadow: theme.shadows.card, gap: theme.spacing.md, padding: theme.spacing.md },
  cardHeader: { alignItems: "center", flexDirection: "row", gap: theme.spacing.smd, minHeight: 56 },
  initial: { alignItems: "center", backgroundColor: theme.colors.brandSoft, borderRadius: 18, height: 56, justifyContent: "center", width: 56 },
  initialLate: { backgroundColor: theme.colors.alertSoft },
  initialText: { ...theme.type.title, color: theme.colors.brand },
  name: theme.type.title,
  status: theme.type.body,
  lateText: { color: theme.colors.alert },
  slots: { flexDirection: "row", gap: theme.spacing.sm },
  slot: { alignItems: "center", borderCurve: "continuous", borderRadius: 14, flex: 1, gap: 2, paddingVertical: 10 },
  slotText: theme.type.caption,
  add: { marginTop: theme.spacing.xs }
}));
