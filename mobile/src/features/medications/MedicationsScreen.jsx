import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useState } from "react";

import { colors } from "../../theme/colors";
import { spacing } from "../../theme/spacing";
import { useMedicationsViewModel } from "./useMedicationsViewModel";

export function MedicationsScreen() {
  const viewModel = useMedicationsViewModel();
  const [name, setName] = useState("");
  const [doseLabel, setDoseLabel] = useState("");
  const [stockQuantity, setStockQuantity] = useState("0");
  const [criticalStockQuantity, setCriticalStockQuantity] = useState("0");
  const [formError, setFormError] = useState(null);
  const [editingMedication, setEditingMedication] = useState(null);

  const handleSave = async () => {
    const medicationName = name.trim();
    const medicationDoseLabel = doseLabel.trim();
    const inventory = { stock_quantity: Number(stockQuantity), critical_stock_quantity: Number(criticalStockQuantity) };

    if (!medicationName || !medicationDoseLabel) {
      setFormError("Escribe el nombre y la dosis del medicamento.");
      return;
    }

    setFormError(null);

    try {
      if (editingMedication) {
        await viewModel.updateMedication(editingMedication.id, { name: medicationName, dose_label: medicationDoseLabel, ...inventory });
        setEditingMedication(null);
      } else {
        await viewModel.saveMedication({ name: medicationName, dose_label: medicationDoseLabel, ...inventory });
      }
      setName("");
      setDoseLabel("");
    } catch {
      // El ViewModel expone el mensaje de la API para presentarlo en la pantalla.
    }
  };

  const startEditing = (medication) => {
    setEditingMedication(medication);
    setName(medication.name);
    setDoseLabel(medication.dose_label);
    setStockQuantity(String(medication.stock_quantity ?? 0));
    setCriticalStockQuantity(String(medication.critical_stock_quantity ?? 0));
    setFormError(null);
  };

  const removeMedication = async (medicationId) => {
    try {
      await viewModel.removeMedication(medicationId);
      if (editingMedication?.id === medicationId) {
        setEditingMedication(null);
        setName("");
        setDoseLabel("");
      }
    } catch {
      // El ViewModel conserva el mensaje producido por la API.
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Text style={styles.kicker}>MediVoz</Text>
          <Text style={styles.title}>Mis medicamentos</Text>
          <Text style={styles.description}>Registra tus medicamentos para preparar los próximos recordatorios.</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Medicamentos registrados</Text>
          {viewModel.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.mutedText}>Cargando medicamentos...</Text>
            </View>
          ) : null}
          {!viewModel.isLoading && viewModel.medications.length === 0 ? (
            <Text style={styles.mutedText}>Aún no hay medicamentos registrados.</Text>
          ) : null}
          {viewModel.medications.map((medication) => (
            <View key={medication.id} style={styles.medicationCard}>
              <Text style={styles.medicationName}>{medication.name}</Text>
              <Text style={styles.medicationDose}>{medication.dose_label}</Text>
              <View style={styles.cardActions}>
                <Pressable accessibilityLabel={`Editar ${medication.name}`} accessibilityRole="button" onPress={() => startEditing(medication)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Editar</Text>
                </Pressable>
                <Pressable accessibilityLabel={`Eliminar ${medication.name}`} accessibilityRole="button" onPress={() => removeMedication(medication.id)} style={styles.deleteButton}>
                  <Text style={styles.buttonText}>Eliminar</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>{editingMedication ? "Editar medicamento" : "Agregar medicamento"}</Text>
          <Text style={styles.fieldLabel}>Nombre</Text>
          <TextInput
            accessibilityLabel="Nombre del medicamento"
            autoCapitalize="words"
            onChangeText={setName}
            placeholder="Ej. Losartan"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            value={name}
          />
          <Text style={styles.fieldLabel}>Dosis o presentación</Text>
          <TextInput
            accessibilityLabel="Dosis o presentación del medicamento"
            onChangeText={setDoseLabel}
            placeholder="Ej. 50 mg"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            value={doseLabel}
          />
          <Text style={styles.fieldLabel}>Existencias actuales</Text>
          <TextInput accessibilityLabel="Existencias actuales" keyboardType="number-pad" onChangeText={setStockQuantity} style={styles.input} value={stockQuantity} />
          <Text style={styles.fieldLabel}>Nivel crítico</Text>
          <TextInput accessibilityLabel="Nivel crítico" keyboardType="number-pad" onChangeText={setCriticalStockQuantity} style={styles.input} value={criticalStockQuantity} />
          {formError ? <Text accessibilityRole="alert" style={styles.errorText}>{formError}</Text> : null}
          {viewModel.errorMessage ? <Text accessibilityRole="alert" style={styles.errorText}>{viewModel.errorMessage}</Text> : null}
          <Pressable
            accessibilityLabel={editingMedication ? "Guardar cambios del medicamento" : "Guardar medicamento"}
            accessibilityRole="button"
            disabled={viewModel.isSaving}
            onPress={handleSave}
            style={({ pressed }) => [styles.button, pressed ? styles.buttonPressed : null, viewModel.isSaving ? styles.buttonDisabled : null]}
          >
            <Text style={styles.buttonText}>{viewModel.isSaving ? "Guardando..." : "Guardar medicamento"}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background
  },
  container: {
    gap: spacing.lg,
    padding: spacing.xl
  },
  hero: {
    gap: spacing.sm
  },
  kicker: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.5
  },
  title: {
    color: colors.text,
    fontSize: 34,
    fontWeight: "800",
    lineHeight: 40
  },
  description: {
    color: colors.mutedText,
    fontSize: 18,
    lineHeight: 27
  },
  section: {
    gap: spacing.md
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800"
  },
  loadingRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm
  },
  mutedText: {
    color: colors.mutedText,
    fontSize: 16,
    lineHeight: 24
  },
  medicationCard: {
    backgroundColor: colors.successBackground,
    borderColor: colors.success,
    borderRadius: 18,
    borderWidth: 1,
    gap: 4,
    padding: spacing.lg
  },
  medicationName: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800"
  },
  medicationDose: {
    color: colors.mutedText,
    fontSize: 17
  },
  cardActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm
  },
  secondaryButton: {
    alignItems: "center",
    borderColor: colors.primary,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 44
  },
  secondaryButtonText: {
    color: colors.primary,
    fontWeight: "800"
  },
  deleteButton: {
    alignItems: "center",
    backgroundColor: colors.danger,
    borderRadius: 12,
    flex: 1,
    justifyContent: "center",
    minHeight: 44
  },
  formCard: {
    backgroundColor: colors.onPrimary,
    borderColor: colors.primary,
    borderRadius: 20,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.lg
  },
  fieldLabel: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    marginTop: spacing.sm
  },
  input: {
    borderColor: colors.mutedText,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 18,
    minHeight: 52,
    paddingHorizontal: spacing.md
  },
  errorText: {
    color: colors.danger,
    fontSize: 16,
    fontWeight: "700"
  },
  button: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: 16,
    justifyContent: "center",
    marginTop: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.lg
  },
  buttonPressed: {
    opacity: 0.8
  },
  buttonDisabled: {
    opacity: 0.6
  },
  buttonText: {
    color: colors.onPrimary,
    fontSize: 18,
    fontWeight: "800"
  }
});
