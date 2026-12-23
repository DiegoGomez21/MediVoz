import { useState } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { Stepper } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { tapLight } from "../../feedback/haptics";
import { makeStyles, useTheme } from "../../theme";
import { formatTime, formatUnits, unitOf } from "../../utils/format";
import { MOMENTS, momentOf, momentPalette } from "../../utils/moments";
import { MedicationNameField } from "./MedicationNameField";
import { emptyScheduleForm, scheduleFormFor, schedulePayload, toggleMoment } from "./schedule";
import { ScheduleFields } from "./ScheduleFields";

const EMPTY_CATALOG_FIELDS = { catalog_cum: null, active_ingredient: null, pharmaceutical_form: null, laboratory: null };
const STEPS = 3;

function catalogEntryOf(medication) {
  if (!medication?.catalog_cum) {
    return null;
  }
  return {
    cum: medication.catalog_cum,
    active_ingredient: medication.active_ingredient,
    pharmaceutical_form: medication.pharmaceutical_form,
    laboratory: medication.laboratory
  };
}

// Las existencias admiten medias tabletas ("29,5"); el aviso, solo enteros. Vacío no es cero.
function parseQuantity(text, allowsHalf = false) {
  const clean = String(text).trim().replace(",", ".");
  const quantity = Number(clean);
  const isValid = clean !== "" && (allowsHalf ? Number.isInteger(quantity * 2) : Number.isInteger(quantity));
  return isValid && quantity >= 0 ? quantity : null;
}

function MomentToggle({ moment, times, onToggle }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = momentPalette(moment.key, theme.colors);
  const isOn = times.length > 0;
  const color = { color: isOn ? palette.foreground : theme.colors.ink };
  const hours = (isOn ? times : [moment.defaultTime]).map(formatTime).join(", ");

  return (
    <PressableScale
      accessibilityLabel={moment.label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isOn }}
      accessibilityValue={{ text: hours }}
      contentStyle={[styles.moment, theme.surfaceBorder, isOn ? { backgroundColor: palette.background } : null]}
      onPress={() => {
        tapLight();
        onToggle(moment.key);
      }}
    >
      <Ionicons color={color.color} name={moment.icon} size={28} />
      <View style={styles.flex}>
        <Text style={[styles.momentLabel, color]}>{moment.label}</Text>
        <Text style={[styles.momentTime, color]}>{hours}</Text>
      </View>
      <Ionicons color={color.color} name={isOn ? "checkmark-circle" : "ellipse-outline"} size={32} />
    </PressableScale>
  );
}

/** Agregar en tres pasos, o cambiar una medicina en una sola pantalla. `times` son sus recordatorios actuales. */
export function MedicationForm({ medication, times = [], backLabel, isSaving, errorMessage, onSave, onBack, onVoice }) {
  const styles = useStyles();
  const [initialSchedule] = useState(() => (medication ? scheduleFormFor(medication, times) : emptyScheduleForm()));
  const [step, setStep] = useState(1);
  const [name, setName] = useState(medication?.name ?? "");
  const [doseLabel, setDoseLabel] = useState(medication?.dose_label ?? "");
  const [stock, setStock] = useState(medication ? String(medication.stock_quantity ?? 0).replace(".", ",") : "");
  const [criticalStock, setCriticalStock] = useState(String(medication?.critical_stock_quantity ?? 5));
  const [catalogEntry, setCatalogEntry] = useState(() => catalogEntryOf(medication));
  const [schedule, setSchedule] = useState(initialSchedule);
  const [showsAllOptions, setShowsAllOptions] = useState(false);
  const [formError, setFormError] = useState(null);
  const unit = unitOf({ dose_label: doseLabel, pharmaceutical_form: catalogEntry?.pharmaceutical_form });
  const hasMixedTimes = Boolean(medication) && !initialSchedule.enabled && times.some((reminder) => reminder.is_active);

  const selectSuggestion = (suggestion) => {
    setName(suggestion.name);
    setDoseLabel(suggestion.dose_label);
    setCatalogEntry(suggestion);
    setFormError(null);
  };

  const nameError = () => (name.trim() && doseLabel.trim() ? null : "Escribe el nombre y la dosis de la medicina.");
  const scheduleError = () => (schedule.enabled ? schedulePayload(schedule).error ?? null : null);

  const goNext = () => {
    const error = step === 1 ? nameError() : scheduleError();
    setFormError(error);
    if (!error) {
      setStep(step + 1);
    }
  };

  const goBack = () => {
    setFormError(null);
    if (showsAllOptions && step === 2) {
      setShowsAllOptions(false);
    } else if (medication || step === 1) {
      onBack();
    } else {
      setStep(step - 1);
    }
  };

  const save = async () => {
    const stockQuantity = parseQuantity(stock, true);
    const criticalQuantity = parseQuantity(criticalStock);
    const error =
      nameError() ??
      scheduleError() ??
      (stockQuantity === null ? "Escribe cuántas tienes, por ejemplo 30 o 29,5. Si no tienes, escribe 0." : null) ??
      (criticalQuantity === null ? "Escribe con cuántas quieres que te avisemos, por ejemplo 5." : null);
    setFormError(error);
    if (error) {
      return;
    }

    const values = { name: name.trim(), dose_label: doseLabel.trim(), stock_quantity: stockQuantity, critical_stock_quantity: criticalQuantity };
    // La pauta solo se envía si cambió: enviarla vuelve a encender las alarmas que estaban en pausa.
    if (!medication || JSON.stringify(schedule) !== JSON.stringify(initialSchedule)) {
      if (schedule.enabled) {
        values.schedule = schedulePayload(schedule).schedule;
      } else if (initialSchedule.enabled) {
        values.schedule = null;
      }
    }
    if (catalogEntry) {
      Object.assign(values, {
        catalog_cum: catalogEntry.cum,
        active_ingredient: catalogEntry.active_ingredient,
        pharmaceutical_form: catalogEntry.pharmaceutical_form,
        laboratory: catalogEntry.laboratory
      });
    } else if (medication?.catalog_cum) {
      Object.assign(values, EMPTY_CATALOG_FIELDS);
    }
    await onSave(values);
  };

  const error = formError ?? errorMessage;
  const nameFields = (
    <Surface style={styles.card}>
      <MedicationNameField catalogEntry={catalogEntry} onChangeText={setName} onClearCatalog={() => setCatalogEntry(null)} onSelect={selectSuggestion} value={name} />
      <TextField accessibilityLabel="Dosis de la medicina" helper="Como aparece en la caja." label="Dosis" onChangeText={setDoseLabel} placeholder="Ej. 50 mg" value={doseLabel} />
    </Surface>
  );
  const stockFields = (
    <Surface style={styles.card}>
      <TextField accessibilityLabel="Cuántas tienes" keyboardType="decimal-pad" label="¿Cuántas tienes hoy?" onChangeText={setStock} placeholder="Ej. 30" value={stock} />
      <TextField accessibilityLabel="Avisar cuando queden" helper="Así alcanzas a comprar más." keyboardType="number-pad" label="Avísame cuando queden" onChangeText={setCriticalStock} value={criticalStock} />
    </Surface>
  );
  const allScheduleFields = (
    <Surface style={styles.card}>
      <ScheduleFields hideSwitch={!medication} onChange={setSchedule} unit={unit} value={schedule} />
    </Surface>
  );

  if (medication) {
    return (
      <Screen backLabel={medication.name} hideSettings onBack={goBack} title={`Cambiar ${medication.name}`}>
        {nameFields}
        {stockFields}
        {hasMixedTimes ? <Notice tone="info">Esta medicina tiene tomas con días o cantidades distintas. Si las programas aquí, se reemplazan.</Notice> : null}
        {allScheduleFields}
        {error ? <Notice>{error}</Notice> : null}
        <Button accessibilityLabel="Guardar cambios" loading={isSaving} onPress={save} size="lg" title={isSaving ? "Guardando..." : "Guardar cambios"} />
      </Screen>
    );
  }

  return (
    <Screen
      backLabel={step === 1 ? backLabel : "Atrás"}
      description={`Paso ${step} de ${STEPS}`}
      hideSettings
      key={`${step}-${showsAllOptions}`}
      onBack={goBack}
      title={step === 1 ? "¿Qué medicina es?" : step === 2 ? "¿Cuándo la tomas?" : "¿Cuántas tienes en casa?"}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.steps}>
        {Array.from({ length: STEPS }, (_, index) => <View key={index} style={[styles.step, index < step ? styles.stepDone : null]} />)}
      </View>

      {step === 1 ? nameFields : null}
      {step === 2 && showsAllOptions ? allScheduleFields : null}
      {step === 2 && !showsAllOptions ? (
        <>
          <View style={styles.moments}>
            {MOMENTS.map((moment) => (
              <MomentToggle
                key={moment.key}
                moment={moment}
                onToggle={(key) => setSchedule((current) => toggleMoment(current, key))}
                times={schedule.times.filter((time) => momentOf(time) === moment.key)}
              />
            ))}
          </View>
          <Surface style={styles.card}>
            <Stepper formatValue={(dose) => formatUnits(dose, unit)} label="Cuánto en cada toma" max={20} min={0.5} onChange={(dose) => setSchedule((current) => ({ ...current, dose }))} step={0.5} value={schedule.dose} />
          </Surface>
          <Button accessibilityLabel="Otra hora o cada cierto tiempo" icon="time-outline" onPress={() => setShowsAllOptions(true)} title="Otra hora o cada cierto tiempo" variant="inverse" />
        </>
      ) : null}
      {step === 3 ? stockFields : null}

      {error ? <Notice>{error}</Notice> : null}
      {step < STEPS ? (
        <Button accessibilityLabel="Seguir" onPress={goNext} size="lg" title="Seguir" />
      ) : (
        <Button accessibilityLabel="Guardar medicina" icon="checkmark" loading={isSaving} onPress={save} size="lg" title={isSaving ? "Guardando..." : "Guardar medicina"} />
      )}
      {step === 1 && onVoice ? <Button accessibilityLabel="Prefiero decirlo hablando" icon="mic-outline" onPress={onVoice} title="Prefiero decirlo hablando" variant="inverse" /> : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1 },
  card: { gap: theme.spacing.lg, padding: theme.spacing.mdl },
  steps: { flexDirection: "row", gap: theme.spacing.sm },
  step: { backgroundColor: theme.colors.canvasLine, borderRadius: theme.radius.full, flex: 1, height: 8, opacity: theme.isHighContrast ? 0.3 : 1 },
  stepDone: { backgroundColor: theme.colors.canvasAccent, opacity: 1 },
  moments: { gap: theme.spacing.smd },
  moment: {
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    flexDirection: "row",
    gap: theme.spacing.smd,
    minHeight: 76,
    paddingHorizontal: theme.spacing.mdl,
    paddingVertical: theme.spacing.smd
  },
  momentLabel: theme.type.title,
  momentTime: theme.type.body
}));
