import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { Button, ConfirmButton } from "../../components/Button";
import { Badge } from "../../components/Controls";
import { Notice, Screen, Section, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles, useTheme } from "../../theme";
import { useMotion } from "../../theme/motion";
import { formatUnits } from "../../utils/format";
import { MedicationNameField } from "./MedicationNameField";
import { describeSchedule, emptyScheduleForm, scheduleFormOf, schedulePayload } from "./schedule";
import { ScheduleFields } from "./ScheduleFields";
import { useMedicationsViewModel } from "./useMedicationsViewModel";

const EMPTY_CATALOG_FIELDS = { catalog_cum: null, active_ingredient: null, pharmaceutical_form: null, laboratory: null };

function catalogEntryOf(medication) {
  if (!medication.catalog_cum) {
    return null;
  }
  return {
    cum: medication.catalog_cum,
    active_ingredient: medication.active_ingredient,
    pharmaceutical_form: medication.pharmaceutical_form,
    laboratory: medication.laboratory
  };
}

// Las existencias admiten medias tabletas ("29,5"); el nivel crítico, solo enteros.
function parseQuantity(text, allowsHalf = false) {
  const quantity = Number(String(text).trim().replace(",", ".") || "0");
  const isValid = allowsHalf ? Number.isInteger(quantity * 2) : Number.isInteger(quantity);
  return isValid && quantity >= 0 ? quantity : null;
}

function MedicationRow({ medication, isFirst, onEdit, onRemove, disabled }) {
  const styles = useStyles();
  const showsIngredient = medication.active_ingredient && !medication.active_ingredient.toLowerCase().includes(medication.name.toLowerCase());

  return (
    <View style={[styles.row, isFirst ? null : styles.rowSeparator]}>
      <View style={styles.rowHeader}>
        <View style={[styles.initial, medication.is_stock_low ? styles.initialLow : null]}>
          <Text style={[styles.initialText, medication.is_stock_low ? styles.initialTextLow : null]}>{medication.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.rowText}>
          <Text style={styles.name}>{medication.name}</Text>
          <Text style={styles.details}>{medication.dose_label}</Text>
          {showsIngredient ? <Text style={styles.details}>{`Principio activo: ${medication.active_ingredient}`}</Text> : null}
          {medication.schedule ? <Text style={styles.schedule}>{describeSchedule(medication.schedule)}</Text> : null}
        </View>
      </View>
      <View style={styles.badges}>
        {medication.stock_quantity !== undefined ? (
          <Badge icon={medication.is_stock_low ? "alert-circle" : "cube-outline"} tone={medication.is_stock_low ? "danger" : "neutral"}>
            {medication.is_stock_low ? `Queda poco: ${formatUnits(medication.stock_quantity)}` : formatUnits(medication.stock_quantity)}
          </Badge>
        ) : null}
        {medication.catalog_cum ? <Badge icon="shield-checkmark" tone="success">Catálogo INVIMA</Badge> : null}
      </View>
      <View style={styles.actions}>
        <Button accessibilityLabel={`Editar ${medication.name}`} icon="create-outline" onPress={() => onEdit(medication)} style={styles.action} title="Editar" variant="secondary" />
        <ConfirmButton accessibilityLabel={`Eliminar ${medication.name}`} disabled={disabled} icon="trash-outline" onConfirm={() => onRemove(medication)} style={styles.action} title="Eliminar" />
      </View>
    </View>
  );
}

export function MedicationsScreen() {
  const viewModel = useMedicationsViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const motion = useMotion();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [doseLabel, setDoseLabel] = useState("");
  const [stockQuantity, setStockQuantity] = useState("0");
  const [criticalStockQuantity, setCriticalStockQuantity] = useState("0");
  const [catalogEntry, setCatalogEntry] = useState(null);
  const [schedule, setSchedule] = useState(() => emptyScheduleForm());
  const [formError, setFormError] = useState(null);
  const [editingMedication, setEditingMedication] = useState(null);

  const scrollRef = useRef(null);

  // Las filas solo se animan cuando el usuario agrega o quita una, no al abrir la pantalla.
  const animatesRows = useRef(false);
  useEffect(() => {
    if (!viewModel.isLoading) {
      animatesRows.current = true;
    }
  }, [viewModel.isLoading]);

  const hasMedications = viewModel.medications.length > 0;
  // Sin medicamentos el formulario es la pantalla: la lista vacía invita a registrar el primero.
  const showsForm = isFormOpen || (viewModel.hasLoaded && !hasMedications);

  const resetForm = () => {
    setEditingMedication(null);
    setName("");
    setDoseLabel("");
    setStockQuantity("0");
    setCriticalStockQuantity("0");
    setCatalogEntry(null);
    setSchedule(emptyScheduleForm());
    setFormError(null);
    setIsFormOpen(false);
  };

  const selectSuggestion = (suggestion) => {
    setName(suggestion.name);
    setDoseLabel(suggestion.dose_label);
    setCatalogEntry(suggestion);
    setFormError(null);
  };

  const handleSave = async () => {
    const medicationName = name.trim();
    const medicationDoseLabel = doseLabel.trim();
    const stock = parseQuantity(stockQuantity, true);
    const criticalStock = parseQuantity(criticalStockQuantity);

    if (!medicationName || !medicationDoseLabel) {
      setFormError("Escribe el nombre y la dosis del medicamento.");
      return;
    }
    if (stock === null || criticalStock === null) {
      setFormError("Escribe las existencias en unidades o medias, por ejemplo 30 o 29,5, y el nivel crítico en unidades enteras.");
      return;
    }

    const medication = { name: medicationName, dose_label: medicationDoseLabel, stock_quantity: stock, critical_stock_quantity: criticalStock };
    if (schedule.enabled) {
      const result = schedulePayload(schedule);
      if (result.error) {
        setFormError(result.error);
        return;
      }
      medication.schedule = result.schedule;
    } else if (editingMedication?.schedule) {
      medication.schedule = null;
    }

    setFormError(null);
    if (catalogEntry) {
      Object.assign(medication, {
        catalog_cum: catalogEntry.cum,
        active_ingredient: catalogEntry.active_ingredient,
        pharmaceutical_form: catalogEntry.pharmaceutical_form,
        laboratory: catalogEntry.laboratory
      });
    } else if (editingMedication?.catalog_cum) {
      Object.assign(medication, EMPTY_CATALOG_FIELDS);
    }

    try {
      if (editingMedication) {
        await viewModel.updateMedication(editingMedication.id, medication);
      } else {
        await viewModel.saveMedication(medication);
      }
      notifySuccess();
      showToast({ message: editingMedication ? `${medicationName} actualizado` : `${medicationName} guardado`, tone: "success" });
      resetForm();
    } catch {
      // El ViewModel expone el mensaje de la API para presentarlo en la pantalla.
    }
  };

  const startEditing = (medication) => {
    setEditingMedication(medication);
    setName(medication.name);
    setDoseLabel(medication.dose_label);
    setStockQuantity(String(medication.stock_quantity ?? 0).replace(".", ","));
    setCriticalStockQuantity(String(medication.critical_stock_quantity ?? 0));
    setCatalogEntry(catalogEntryOf(medication));
    setSchedule(scheduleFormOf(medication.schedule));
    setFormError(null);
    setIsFormOpen(true);
    // El formulario está arriba de la lista: se sube para que el usuario vea lo que va a editar.
    scrollRef.current?.scrollTo?.({ y: 0, animated: motion.level !== "none" });
  };

  const removeMedication = async (medication) => {
    try {
      await viewModel.removeMedication(medication.id);
      showToast({ message: `${medication.name} eliminado` });
      if (editingMedication?.id === medication.id) {
        resetForm();
      }
    } catch {
      // El ViewModel conserva el mensaje producido por la API.
    }
  };

  return (
    <Screen description="Registra tus medicamentos para preparar los próximos recordatorios." scrollRef={scrollRef} title="Mis medicamentos">
      {viewModel.errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadMedications}>{viewModel.errorMessage}</Notice> : null}

      {showsForm ? (
        <Section title={editingMedication ? "Editar medicamento" : "Agregar medicamento"}>
          <Surface style={styles.form}>
            <MedicationNameField catalogEntry={catalogEntry} onChangeText={setName} onClearCatalog={() => setCatalogEntry(null)} onSelect={selectSuggestion} value={name} />
            <TextField accessibilityLabel="Dosis o presentación del medicamento" label="Dosis o presentación" onChangeText={setDoseLabel} placeholder="Ej. 50 mg" value={doseLabel} />
            <View style={styles.quantities}>
              <View style={styles.quantity}>
                <TextField accessibilityLabel="Cuántas tienes" helper="Unidades que tienes hoy." keyboardType="decimal-pad" label="Cuántas tienes" onChangeText={setStockQuantity} value={stockQuantity} />
              </View>
              <View style={styles.quantity}>
                <TextField accessibilityLabel="Avisar cuando queden" helper="Te avisamos para comprar más." keyboardType="number-pad" label="Avisar cuando queden" onChangeText={setCriticalStockQuantity} value={criticalStockQuantity} />
              </View>
            </View>
            <Text accessibilityRole="header" style={styles.formHeading}>¿Cómo lo tomas?</Text>
            <ScheduleFields onChange={setSchedule} value={schedule} />
            {formError ? <Notice>{formError}</Notice> : null}
            <Button
              accessibilityLabel={editingMedication ? "Guardar cambios del medicamento" : "Guardar medicamento"}
              loading={viewModel.isSaving}
              onPress={handleSave}
              size="lg"
              title={viewModel.isSaving ? "Guardando..." : editingMedication ? "Guardar cambios" : "Guardar medicamento"}
            />
            {hasMedications ? <Button accessibilityLabel="Cancelar" onPress={resetForm} title="Cancelar" variant="secondary" /> : null}
          </Surface>
        </Section>
      ) : null}

      <Section
        action={hasMedications && !showsForm ? <Button accessibilityLabel="Agregar medicamento" icon="add" onPress={() => setIsFormOpen(true)} title="Agregar" /> : null}
        title="Registrados"
      >
        {viewModel.isLoading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={theme.colors.ink} />
            <Text style={styles.details}>Cargando medicamentos...</Text>
          </View>
        ) : null}
        {viewModel.hasLoaded && !hasMedications ? <Text style={styles.details}>Aún no hay medicamentos registrados.</Text> : null}
        {hasMedications ? (
          <Surface style={styles.list}>
            {viewModel.medications.map((medication, index) => (
              <Animated.View entering={animatesRows.current ? motion.enter : undefined} exiting={motion.exit} key={medication.id} layout={motion.layout}>
                <MedicationRow disabled={viewModel.isSaving} isFirst={index === 0} medication={medication} onEdit={startEditing} onRemove={removeMedication} />
              </Animated.View>
            ))}
          </Surface>
        ) : null}
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  loadingRow: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  list: { gap: 0, paddingVertical: theme.spacing.xs },
  row: { gap: theme.spacing.smd, paddingVertical: theme.spacing.md },
  rowSeparator: { borderTopColor: theme.colors.separator, borderTopWidth: theme.isHighContrast ? 2 : 1 },
  rowHeader: { alignItems: "center", flexDirection: "row", gap: theme.spacing.smd },
  rowText: { flex: 1, gap: 2 },
  name: theme.type.headline,
  details: theme.type.subhead,
  schedule: { ...theme.type.subhead, color: theme.colors.teal },
  formHeading: { ...theme.type.headline, marginTop: theme.spacing.sm },
  initial: { alignItems: "center", backgroundColor: theme.colors.tealSoft, borderRadius: theme.radius.full, height: 48, justifyContent: "center", width: 48 },
  initialLow: { backgroundColor: theme.colors.coralSoft },
  initialText: { color: theme.colors.teal, fontFamily: theme.fonts.display, fontSize: 22 },
  initialTextLow: { color: theme.colors.coral },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  // Los botones se reparten el ancho y bajan de línea cuando el texto es grande o la pantalla angosta.
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  action: { flexBasis: 120, flexGrow: 1 },
  form: { gap: theme.spacing.md, padding: theme.spacing.mdl },
  quantities: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.smd },
  quantity: { flexBasis: 132, flexGrow: 1 }
}));
