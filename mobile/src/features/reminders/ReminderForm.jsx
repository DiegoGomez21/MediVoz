import { useState } from "react";
import { Text, View } from "react-native";

import { Button } from "../../components/Button";
import { Stepper } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { tapLight } from "../../feedback/haptics";
import { makeStyles } from "../../theme";
import { ALL_DAYS, completeTime, formatTimeInput, formatUnits, isValidTime, WEEK_DAYS } from "../../utils/format";

const TIME_PRESETS = [
  { label: "Mañana", time: "08:00" },
  { label: "Mediodía", time: "12:00" },
  { label: "Tarde", time: "16:00" },
  { label: "Noche", time: "20:00" }
];

// Formulario de recordatorio: medicamento, hora, días, cantidad por toma e indicaciones.
export function ReminderForm({ medications, reminder, isSaving, onSubmit, onCancel }) {
  const styles = useStyles();
  const [medicationId, setMedicationId] = useState(reminder?.medication_id ?? medications[0]?.id ?? null);
  const [timeOfDay, setTimeOfDay] = useState(reminder?.time_of_day ?? "");
  const [days, setDays] = useState(reminder?.days_of_week ?? ALL_DAYS);
  const [doseQuantity, setDoseQuantity] = useState(reminder?.dose_quantity ?? 1);
  const [instructions, setInstructions] = useState(reminder?.instructions ?? "");
  const [formError, setFormError] = useState(null);
  // La lista de medicamentos llega después del primer dibujo: se elige el primero mientras no haya otro.
  const selectedMedicationId = medicationId ?? medications[0]?.id ?? null;

  const toggleDay = (day) => {
    tapLight();
    setDays((currentDays) => currentDays.includes(day) ? currentDays.filter((currentDay) => currentDay !== day) : [...currentDays, day].sort((first, second) => first - second));
  };

  const handleSubmit = () => {
    const time = completeTime(timeOfDay);

    if (selectedMedicationId === null) {
      setFormError("Primero registra y selecciona un medicamento.");
      return;
    }
    if (!isValidTime(time)) {
      setFormError("Escribe una hora válida en formato HH:MM, por ejemplo 08:00.");
      return;
    }
    if (days.length === 0) {
      setFormError("Elige al menos un día de la semana.");
      return;
    }

    setFormError(null);
    setTimeOfDay(time);
    onSubmit({
      medication_id: selectedMedicationId,
      time_of_day: time,
      days_of_week: days,
      dose_quantity: doseQuantity,
      instructions: instructions.trim() || null
    });
  };

  return (
    <Surface style={styles.form}>
      <View style={styles.group}>
        <Text style={styles.label}>Medicamento</Text>
        {medications.length === 0 ? <Text style={styles.helper}>Registra al menos un medicamento antes de programar una toma.</Text> : null}
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {medications.map((medication) => {
            const isSelected = medication.id === selectedMedicationId;
            return (
              <PressableScale
                accessibilityLabel={`Seleccionar ${medication.name}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                contentStyle={[styles.choice, isSelected ? styles.selected : null]}
                key={medication.id}
                onPress={() => setMedicationId(medication.id)}
                style={styles.choiceItem}
              >
                <Text style={[styles.choiceName, isSelected ? styles.selectedText : null]}>{medication.name}</Text>
                <Text style={[styles.choiceDose, isSelected ? styles.selectedText : null]}>{medication.dose_label}</Text>
              </PressableScale>
            );
          })}
        </View>
      </View>

      <View style={styles.group}>
        <TextField
          accessibilityLabel="Hora del recordatorio"
          autoCapitalize="none"
          helper="Formato de 24 horas. Las 8 de la noche son las 20:00."
          keyboardType="number-pad"
          label="Hora"
          maxLength={5}
          onBlur={() => setTimeOfDay((currentTime) => currentTime ? completeTime(currentTime) : currentTime)}
          onChangeText={(text) => setTimeOfDay(formatTimeInput(text))}
          placeholder="08:00"
          value={timeOfDay}
        />
        <View style={styles.choices}>
          {TIME_PRESETS.map((preset) => {
            const isSelected = timeOfDay === preset.time;
            return (
              <PressableScale
                accessibilityLabel={`Usar ${preset.label.toLowerCase()}, ${preset.time}`}
                accessibilityRole="button"
                contentStyle={[styles.preset, isSelected ? styles.selected : null]}
                key={preset.time}
                onPress={() => setTimeOfDay(preset.time)}
              >
                <Text style={[styles.presetText, isSelected ? styles.selectedText : null]}>{`${preset.label} ${preset.time}`}</Text>
              </PressableScale>
            );
          })}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.label}>Días</Text>
        <View style={styles.days}>
          {WEEK_DAYS.map((day) => {
            const isSelected = days.includes(day.value);
            return (
              <PressableScale
                accessibilityLabel={day.name}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
                contentStyle={[styles.day, isSelected ? styles.selected : null]}
                key={day.value}
                onPress={() => toggleDay(day.value)}
              >
                <Text style={[styles.dayText, isSelected ? styles.selectedText : null]}>{day.short}</Text>
              </PressableScale>
            );
          })}
        </View>
        {days.length < ALL_DAYS.length ? <Button accessibilityLabel="Elegir todos los días" onPress={() => setDays(ALL_DAYS)} title="Todos los días" variant="secondary" /> : null}
      </View>

      <Stepper formatValue={formatUnits} label="Cantidad por toma" max={20} min={0.5} onChange={setDoseQuantity} step={0.5} value={doseQuantity} />

      <TextField
        accessibilityLabel="Indicaciones del recordatorio"
        label="Indicaciones (opcional)"
        maxLength={160}
        onChangeText={setInstructions}
        placeholder="Ej. Con el desayuno"
        value={instructions}
      />

      {formError ? <Notice>{formError}</Notice> : null}
      <Button
        accessibilityLabel={reminder ? "Guardar cambios del recordatorio" : "Guardar recordatorio"}
        loading={isSaving}
        onPress={handleSubmit}
        size="lg"
        title={isSaving ? "Guardando..." : reminder ? "Guardar cambios" : "Guardar recordatorio"}
      />
      {onCancel ? <Button accessibilityLabel="Cancelar" onPress={onCancel} title="Cancelar" variant="secondary" /> : null}
    </Surface>
  );
}

const useStyles = makeStyles((theme) => {
  const option = {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderCurve: "continuous",
    borderWidth: 2
  };

  return {
    form: { gap: theme.spacing.lg, padding: theme.spacing.mdl },
    group: { gap: theme.spacing.smd },
    label: theme.type.label,
    helper: theme.type.subhead,
    choices: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    // Un nombre largo ocupa como máximo el ancho del formulario y baja de línea.
    choiceItem: { maxWidth: "100%" },
    choice: { ...option, borderRadius: theme.radius.sm, gap: 2, minHeight: 50, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
    choiceName: theme.type.bodyStrong,
    choiceDose: theme.type.subhead,
    preset: { ...option, borderRadius: theme.radius.full, justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.md },
    presetText: theme.type.label,
    // Los siete días bajan a una segunda fila en pantallas angostas en vez de encogerse.
    days: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    day: { ...option, alignItems: "center", borderRadius: theme.radius.full, height: 48, justifyContent: "center", width: 48 },
    dayText: theme.type.label,
    selected: { backgroundColor: theme.colors.ink, borderColor: theme.colors.ink },
    selectedText: { color: theme.colors.onInk }
  };
});
