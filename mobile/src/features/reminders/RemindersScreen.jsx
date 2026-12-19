import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Button, ConfirmButton } from "../../components/Button";
import { Badge } from "../../components/Controls";
import { Notice, Screen, Section, Surface } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles, useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";
import { currentTime, formatClock, formatDays, formatUnits } from "../../utils/format";
import { ReminderForm } from "./ReminderForm";
import { useRemindersViewModel } from "./useRemindersViewModel";

const STATUS_TAKEN = "taken";
const STATUS_SKIPPED = "skipped";

function nameOf(reminder) {
  return reminder.medication?.name ?? "Medicamento";
}

function doseSummary(reminder) {
  const parts = [reminder.medication?.dose_label];
  if (reminder.dose_quantity > 1) {
    parts.push(formatUnits(reminder.dose_quantity));
  }
  return parts.filter(Boolean).join(" · ");
}

function TodayCard({ reminder, isBusy, onTaken, onSkip, onUndo }) {
  const styles = useStyles();
  const medicationName = nameOf(reminder);
  const isTaken = reminder.today_status === STATUS_TAKEN;
  const isSkipped = reminder.today_status === STATUS_SKIPPED;
  const isOverdue = !isTaken && !isSkipped && reminder.time_of_day < currentTime();
  const at = `a las ${reminder.time_of_day}`;

  return (
    <Surface style={[styles.todayCard, isTaken ? styles.todayTaken : null]}>
      <View style={styles.todayHeader}>
        <Text style={styles.time}>{reminder.time_of_day}</Text>
        <View style={styles.todayText}>
          <Text style={styles.name}>{medicationName}</Text>
          <Text style={styles.details}>{doseSummary(reminder)}</Text>
        </View>
      </View>
      {reminder.instructions ? <Text style={styles.details}>{reminder.instructions}</Text> : null}
      {isTaken ? <Badge icon="checkmark-circle" tone="success">{reminder.today_logged_at ? `Tomada a las ${formatClock(reminder.today_logged_at)}` : "Toma confirmada"}</Badge> : null}
      {isSkipped ? <Badge icon="remove-circle-outline">Omitida hoy</Badge> : null}
      {isOverdue ? <Badge icon="time" tone="danger">Atrasada</Badge> : null}

      {isTaken || isSkipped ? (
        <Button accessibilityLabel={`Deshacer el registro de ${medicationName} ${at}`} disabled={isBusy} icon="arrow-undo" onPress={() => onUndo(reminder)} title="Deshacer" variant="secondary" />
      ) : (
        <View style={styles.actions}>
          <Button
            accessibilityLabel={`Confirmar toma de ${medicationName} ${at}`}
            disabled={isBusy}
            icon="checkmark"
            onPress={() => onTaken(reminder)}
            size="lg"
            style={styles.primaryAction}
            title={isBusy ? "Confirmando..." : "Marcar tomada"}
            variant="success"
          />
          <Button accessibilityLabel={`Omitir la toma de ${medicationName} ${at}`} disabled={isBusy} onPress={() => onSkip(reminder)} size="lg" style={styles.action} title="Omitir" variant="secondary" />
        </View>
      )}
    </Surface>
  );
}

function ReminderRow({ reminder, isFirst, isBusy, onEdit, onToggle, onRemove }) {
  const styles = useStyles();
  const medicationName = nameOf(reminder);
  const at = `a las ${reminder.time_of_day}`;

  return (
    <View style={[styles.row, isFirst ? null : styles.rowSeparator]}>
      <View style={styles.rowHeader}>
        <Text style={[styles.rowTime, reminder.is_active ? null : styles.paused]}>{reminder.time_of_day}</Text>
        <View style={styles.todayText}>
          <Text style={[styles.name, reminder.is_active ? null : styles.paused]}>{medicationName}</Text>
          <Text style={styles.details}>{[formatDays(reminder.days_of_week), formatUnits(reminder.dose_quantity ?? 1)].join(" · ")}</Text>
        </View>
      </View>
      {reminder.is_active ? null : <Badge icon="pause-circle-outline">En pausa</Badge>}
      <View style={styles.actions}>
        <Button accessibilityLabel={`Editar recordatorio de ${medicationName} ${at}`} onPress={() => onEdit(reminder)} style={styles.action} title="Editar" variant="secondary" />
        <Button
          accessibilityLabel={`${reminder.is_active ? "Pausar" : "Reanudar"} ${medicationName} ${at}`}
          disabled={isBusy}
          onPress={() => onToggle(reminder)}
          style={styles.action}
          title={reminder.is_active ? "Pausar" : "Reanudar"}
          variant="secondary"
        />
        <ConfirmButton accessibilityLabel={`Eliminar recordatorio de ${medicationName} ${at}`} disabled={isBusy} onConfirm={() => onRemove(reminder)} style={styles.action} title="Eliminar" />
      </View>
    </View>
  );
}

export function RemindersScreen() {
  const viewModel = useRemindersViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const scrollRef = useRef(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState(null);

  // Las tarjetas solo se animan cuando el usuario agrega o quita una, no al abrir la pantalla.
  const animatesRows = useRef(false);
  useEffect(() => {
    if (!viewModel.isLoading) {
      animatesRows.current = true;
    }
  }, [viewModel.isLoading]);

  const hasReminders = viewModel.allReminders.length > 0;
  // Sin recordatorios el formulario es lo primero que se ve.
  const showsForm = isFormOpen || (viewModel.hasLoaded && !hasReminders);
  const isBusy = (reminder) => viewModel.busyReminderIds.includes(reminder.id);

  const closeForm = () => {
    setEditingReminder(null);
    setIsFormOpen(false);
  };

  const openForm = (reminder = null) => {
    setEditingReminder(reminder);
    setIsFormOpen(true);
    // El formulario está arriba de las listas: se sube para que quede a la vista.
    scrollRef.current?.scrollTo?.({ y: 0, animated: motion.level !== "none" });
  };

  // Los errores quedan en el ViewModel, que los muestra arriba de la pantalla.
  const attempt = async (action) => {
    try {
      await action();
    } catch {
      // Sin efecto adicional.
    }
  };

  const handleSubmit = (reminder) => attempt(async () => {
    if (editingReminder) {
      await viewModel.updateReminder(editingReminder.id, reminder);
    } else {
      await viewModel.saveReminder(reminder);
    }
    notifySuccess();
    showToast({ message: editingReminder ? "Recordatorio actualizado" : `Recordatorio guardado para las ${reminder.time_of_day}`, tone: "success" });
    closeForm();
  });

  const undo = (reminder) => attempt(() => viewModel.undoDose(reminder.id));

  const handleTaken = (reminder) => attempt(async () => {
    await viewModel.confirmTaken(reminder.id);
    notifySuccess();
    showToast({ message: `Toma de ${nameOf(reminder)} registrada`, tone: "success", actionLabel: "Deshacer", onAction: () => undo(reminder) });
  });

  const handleSkip = (reminder) => attempt(async () => {
    await viewModel.skipDose(reminder.id);
    showToast({ message: `Toma de ${nameOf(reminder)} omitida`, actionLabel: "Deshacer", onAction: () => undo(reminder) });
  });

  const handleToggle = (reminder) => attempt(async () => {
    await viewModel.setReminderActive(reminder.id, !reminder.is_active);
    showToast({ message: reminder.is_active ? "Recordatorio en pausa" : "Recordatorio reanudado" });
  });

  const handleRemove = (reminder) => attempt(async () => {
    await viewModel.removeReminder(reminder.id);
    showToast({ message: "Recordatorio eliminado" });
    if (editingReminder?.id === reminder.id) {
      closeForm();
    }
  });

  return (
    <Screen description="Organiza las tomas de hoy y confirma cada dosis cuando la realices." scrollRef={scrollRef} title="Recordatorios">
      {viewModel.errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadReminders}>{viewModel.errorMessage}</Notice> : null}

      {showsForm ? (
        <Section title={editingReminder ? "Editar recordatorio" : "Nuevo recordatorio"}>
          <ReminderForm
            isSaving={viewModel.isSaving}
            key={editingReminder?.id ?? "new"}
            medications={viewModel.medications}
            onCancel={hasReminders ? closeForm : null}
            onSubmit={handleSubmit}
            reminder={editingReminder}
          />
        </Section>
      ) : null}

      <Section title="Tomas de hoy">
        {viewModel.isLoading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={theme.colors.ink} />
            <Text style={styles.details}>Cargando recordatorios...</Text>
          </View>
        ) : null}
        {viewModel.hasLoaded && viewModel.reminders.length === 0 ? <Text style={styles.details}>No hay tomas programadas para hoy.</Text> : null}
        {viewModel.reminders.map((reminder) => (
          <Animated.View entering={animatesRows.current ? motion.enter : undefined} exiting={motion.exit} key={reminder.id} layout={motion.layout}>
            <TodayCard isBusy={isBusy(reminder)} onSkip={handleSkip} onTaken={handleTaken} onUndo={undo} reminder={reminder} />
          </Animated.View>
        ))}
      </Section>

      {hasReminders ? (
        <Section action={showsForm ? null : <Button accessibilityLabel="Nuevo recordatorio" icon="add" onPress={() => openForm()} title="Nuevo" />} title="Todos los recordatorios">
          <Surface style={styles.list}>
            {viewModel.allReminders.map((reminder, index) => (
              <Animated.View entering={animatesRows.current ? motion.enter : undefined} exiting={motion.exit} key={reminder.id} layout={motion.layout}>
                <ReminderRow isBusy={isBusy(reminder)} isFirst={index === 0} onEdit={openForm} onRemove={handleRemove} onToggle={handleToggle} reminder={reminder} />
              </Animated.View>
            ))}
          </Surface>
        </Section>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  loadingRow: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  todayCard: { gap: theme.spacing.md, padding: theme.spacing.mdl },
  todayTaken: { backgroundColor: theme.colors.tealSoft },
  todayHeader: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md },
  todayText: { flex: 1, gap: 2, minWidth: 120 },
  time: { color: theme.colors.ink, fontFamily: theme.fonts.display, fontSize: theme.font(32), letterSpacing: -0.8, lineHeight: theme.font(44) },
  name: theme.type.headline,
  details: theme.type.subhead,
  // Los botones se reparten el ancho y bajan de línea cuando el texto es grande o la pantalla angosta.
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  primaryAction: { flexBasis: 180, flexGrow: 2 },
  action: { flexBasis: 96, flexGrow: 1 },
  list: { gap: 0, paddingVertical: theme.spacing.xs },
  row: { gap: theme.spacing.smd, paddingVertical: theme.spacing.md },
  rowSeparator: { borderTopColor: theme.colors.separator, borderTopWidth: theme.isHighContrast ? 2 : 1 },
  rowHeader: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md },
  rowTime: { color: theme.colors.ink, fontFamily: theme.fonts.display, fontSize: theme.font(21), lineHeight: theme.font(25) },
  paused: { color: theme.colors.inkMuted }
}));
