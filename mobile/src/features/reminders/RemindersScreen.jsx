import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { colors } from "../../theme/colors";
import { spacing } from "../../theme/spacing";
import { useRemindersViewModel } from "./useRemindersViewModel";

export function RemindersScreen() {
  const viewModel = useRemindersViewModel();
  const [selectedMedicationId, setSelectedMedicationId] = useState(null);
  const [timeOfDay, setTimeOfDay] = useState("");
  const [formError, setFormError] = useState(null);
  const [editingReminder, setEditingReminder] = useState(null);

  useEffect(() => {
    if (selectedMedicationId === null && viewModel.medications.length > 0) {
      setSelectedMedicationId(viewModel.medications[0].id);
    }
  }, [selectedMedicationId, viewModel.medications]);

  const handleSave = async () => {
    const trimmedTime = timeOfDay.trim();

    if (selectedMedicationId === null) {
      setFormError("Primero registra y selecciona un medicamento.");
      return;
    }

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(trimmedTime)) {
      setFormError("Escribe una hora válida en formato HH:MM, por ejemplo 08:00.");
      return;
    }

    setFormError(null);

    try {
      if (editingReminder) {
        await viewModel.updateReminder(editingReminder.id, { medication_id: selectedMedicationId, time_of_day: trimmedTime });
        setEditingReminder(null);
      } else {
        await viewModel.saveReminder({ medication_id: selectedMedicationId, time_of_day: trimmedTime });
      }
      setTimeOfDay("");
    } catch {
      // El ViewModel conserva el mensaje producido por la API.
    }
  };

  const handleConfirmTaken = async (reminderId) => {
    try {
      await viewModel.confirmTaken(reminderId);
    } catch {
      // El ViewModel conserva el mensaje producido por la API.
    }
  };

  const startEditing = (reminder) => {
    setEditingReminder(reminder);
    setSelectedMedicationId(reminder.medication_id);
    setTimeOfDay(reminder.time_of_day);
    setFormError(null);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Text style={styles.kicker}>MediVoz</Text>
          <Text style={styles.title}>Recordatorios</Text>
          <Text style={styles.description}>Organiza las tomas de hoy y confirma cada dosis cuando la realices.</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Tomas de hoy</Text>
          {viewModel.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.mutedText}>Cargando recordatorios...</Text>
            </View>
          ) : null}
          {!viewModel.isLoading && viewModel.reminders.length === 0 ? (
            <Text style={styles.mutedText}>No hay tomas programadas para hoy.</Text>
          ) : null}
          {viewModel.reminders.map((reminder) => {
            const isTaken = viewModel.takenReminderIds.includes(reminder.id);
            const isTaking = viewModel.takingReminderIds.includes(reminder.id);
            const medicationName = reminder.medication?.name ?? "Medicamento";

            return (
              <View key={reminder.id} style={[styles.reminderCard, isTaken ? styles.reminderTaken : null]}>
                <Text style={styles.reminderTime}>{reminder.time_of_day}</Text>
                <View style={styles.reminderDetails}>
                  <Text style={styles.reminderMedication}>{medicationName}</Text>
                  <Text style={styles.mutedText}>{reminder.medication?.dose_label ?? ""}</Text>
                </View>
                <Pressable
                  accessibilityLabel={`Confirmar toma de ${medicationName} a las ${reminder.time_of_day}`}
                  accessibilityRole="button"
                  disabled={isTaken || isTaking}
                  onPress={() => handleConfirmTaken(reminder.id)}
                  style={({ pressed }) => [styles.takenButton, pressed ? styles.buttonPressed : null, isTaken || isTaking ? styles.buttonDisabled : null]}
                >
                  <Text style={styles.takenButtonText}>{isTaken ? "Toma confirmada" : isTaking ? "Confirmando..." : "Marcar tomada"}</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel={`Editar recordatorio de ${medicationName} a las ${reminder.time_of_day}`}
                  accessibilityRole="button"
                  onPress={() => startEditing(reminder)}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>Editar</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel={`Desactivar ${medicationName} a las ${reminder.time_of_day}`}
                  accessibilityRole="button"
                  onPress={() => viewModel.updateReminder(reminder.id, { is_active: false })}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>Desactivar</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel={`Eliminar recordatorio de ${medicationName} a las ${reminder.time_of_day}`}
                  accessibilityRole="button"
                  onPress={() => viewModel.removeReminder(reminder.id)}
                  style={styles.deleteButton}
                >
                  <Text style={styles.takenButtonText}>Eliminar</Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>{editingReminder ? "Editar recordatorio" : "Nuevo recordatorio"}</Text>
          <Text style={styles.fieldLabel}>Medicamento</Text>
          {viewModel.medications.length === 0 ? <Text style={styles.mutedText}>Registra al menos un medicamento antes de programar una toma.</Text> : null}
          <View style={styles.medicationChoices}>
            {viewModel.medications.map((medication) => {
              const isSelected = medication.id === selectedMedicationId;
              return (
                <Pressable
                  key={medication.id}
                  accessibilityLabel={`Seleccionar ${medication.name}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedMedicationId(medication.id)}
                  style={[styles.medicationChoice, isSelected ? styles.medicationChoiceSelected : null]}
                >
                  <Text style={styles.choiceName}>{medication.name}</Text>
                  <Text style={styles.choiceDose}>{medication.dose_label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.fieldLabel}>Hora</Text>
          <TextInput
            accessibilityLabel="Hora del recordatorio"
            autoCapitalize="none"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            onChangeText={setTimeOfDay}
            placeholder="08:00"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            value={timeOfDay}
          />
          {formError ? <Text accessibilityRole="alert" style={styles.errorText}>{formError}</Text> : null}
          {viewModel.errorMessage ? <Text accessibilityRole="alert" style={styles.errorText}>{viewModel.errorMessage}</Text> : null}
          <Pressable
            accessibilityLabel={editingReminder ? "Guardar cambios del recordatorio" : "Guardar recordatorio"}
            accessibilityRole="button"
            disabled={viewModel.isSaving}
            onPress={handleSave}
            style={({ pressed }) => [styles.saveButton, pressed ? styles.buttonPressed : null, viewModel.isSaving ? styles.buttonDisabled : null]}
          >
            <Text style={styles.saveButtonText}>{viewModel.isSaving ? "Guardando..." : "Guardar recordatorio"}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { gap: spacing.lg, padding: spacing.xl },
  hero: { gap: spacing.sm },
  kicker: { color: colors.primary, fontSize: 18, fontWeight: "700", letterSpacing: 0.5 },
  title: { color: colors.text, fontSize: 34, fontWeight: "800", lineHeight: 40 },
  description: { color: colors.mutedText, fontSize: 18, lineHeight: 27 },
  section: { gap: spacing.md },
  sectionTitle: { color: colors.text, fontSize: 22, fontWeight: "800" },
  loadingRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
  mutedText: { color: colors.mutedText, fontSize: 16, lineHeight: 24 },
  reminderCard: { backgroundColor: colors.onPrimary, borderColor: colors.primary, borderRadius: 18, borderWidth: 1, gap: spacing.md, padding: spacing.lg },
  reminderTaken: { backgroundColor: colors.successBackground, borderColor: colors.success },
  reminderTime: { color: colors.primary, fontSize: 30, fontWeight: "800" },
  reminderDetails: { gap: 2 },
  reminderMedication: { color: colors.text, fontSize: 20, fontWeight: "800" },
  takenButton: { alignItems: "center", backgroundColor: colors.success, borderRadius: 14, justifyContent: "center", minHeight: 48, paddingHorizontal: spacing.md },
  takenButtonText: { color: colors.onPrimary, fontSize: 17, fontWeight: "800" },
  secondaryButton: { alignItems: "center", borderColor: colors.primary, borderRadius: 14, borderWidth: 1, justifyContent: "center", minHeight: 44 },
  secondaryButtonText: { color: colors.primary, fontSize: 16, fontWeight: "800" },
  deleteButton: { alignItems: "center", backgroundColor: colors.danger, borderRadius: 14, justifyContent: "center", minHeight: 44 },
  formCard: { backgroundColor: colors.onPrimary, borderColor: colors.primary, borderRadius: 20, borderWidth: 1, gap: spacing.sm, padding: spacing.lg },
  fieldLabel: { color: colors.text, fontSize: 16, fontWeight: "700", marginTop: spacing.sm },
  medicationChoices: { gap: spacing.sm },
  medicationChoice: { borderColor: colors.mutedText, borderRadius: 12, borderWidth: 1, gap: 2, padding: spacing.md },
  medicationChoiceSelected: { backgroundColor: colors.successBackground, borderColor: colors.primary, borderWidth: 2 },
  choiceName: { color: colors.text, fontSize: 18, fontWeight: "800" },
  choiceDose: { color: colors.mutedText, fontSize: 16 },
  input: { borderColor: colors.mutedText, borderRadius: 12, borderWidth: 1, color: colors.text, fontSize: 18, minHeight: 52, paddingHorizontal: spacing.md },
  errorText: { color: colors.danger, fontSize: 16, fontWeight: "700" },
  saveButton: { alignItems: "center", backgroundColor: colors.primary, borderRadius: 16, justifyContent: "center", marginTop: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg },
  saveButtonText: { color: colors.onPrimary, fontSize: 18, fontWeight: "800" },
  buttonPressed: { opacity: 0.8 },
  buttonDisabled: { opacity: 0.6 }
});
