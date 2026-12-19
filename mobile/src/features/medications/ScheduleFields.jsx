import { Text, View } from "react-native";

import { Button } from "../../components/Button";
import { SegmentedControl, Stepper, SwitchRow } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { TextField } from "../../components/TextField";
import { tapLight } from "../../feedback/haptics";
import { makeStyles } from "../../theme";
import { completeTime, formatTimeInput, formatUnits, isValidTime, WEEK_DAYS } from "../../utils/format";
import { EVERY_HOURS_OPTIONS, FREQUENCY_TYPES, MAX_TIMES_PER_DAY, spreadEveryHours, suggestedTimes } from "./schedule";

const INSTRUCTION_PRESETS = ["Con comida", "En ayunas", "Antes de dormir"];
const START_OPTIONS = [
  { value: "today", label: "Hoy" },
  { value: "tomorrow", label: "Mañana" },
  { value: "other", label: "Otra fecha" }
];
const DURATION_OPTIONS = [
  { value: "continuous", label: "Continuo", accessibilityLabel: "Tratamiento continuo, sin fecha final" },
  { value: "days", label: "Por días" },
  { value: "until", label: "Hasta fecha", accessibilityLabel: "Hasta una fecha" }
];
const HOURS_OPTIONS = EVERY_HOURS_OPTIONS.map((hours) => ({ value: hours, label: `${hours} h`, accessibilityLabel: `Cada ${hours} horas` }));

function TimeField({ label, value, onChange }) {
  return (
    <TextField
      accessibilityLabel={label}
      autoCapitalize="none"
      keyboardType="number-pad"
      label={label}
      maxLength={5}
      onBlur={() => value && onChange(completeTime(value))}
      onChangeText={(text) => onChange(formatTimeInput(text))}
      placeholder="08:00"
      value={value}
    />
  );
}

// Sección "¿Cómo lo tomas?": frecuencia, horas, cantidad, inicio, duración e indicaciones.
export function ScheduleFields({ value, onChange }) {
  const styles = useStyles();
  const update = (patch) => onChange({ ...value, ...patch });
  const setTime = (index, time) => update({ times: value.times.map((current, position) => position === index ? time : current) });
  const usesTimeList = ["times_per_day", "weekdays", "every_days"].includes(value.type);
  const canAddTime = value.type !== "times_per_day" && value.times.length < MAX_TIMES_PER_DAY;
  const firstTime = completeTime(value.firstTime);

  const toggleDay = (day) => {
    tapLight();
    update({ days: value.days.includes(day) ? value.days.filter((current) => current !== day) : [...value.days, day].sort((first, second) => first - second) });
  };

  return (
    <View style={styles.section}>
      <SwitchRow
        description="MediVoz creará los recordatorios de cada toma."
        label="Programar las tomas"
        onValueChange={(enabled) => update({ enabled })}
        value={value.enabled}
      />
      {value.enabled ? (
        <>
          <View accessibilityLabel="¿Cada cuánto lo tomas?" accessibilityRole="radiogroup" style={styles.group}>
            <Text style={styles.label}>¿Cada cuánto lo tomas?</Text>
            {FREQUENCY_TYPES.map((option) => {
              const isSelected = option.value === value.type;
              return (
                <PressableScale
                  accessibilityLabel={option.label}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  contentStyle={[styles.option, isSelected ? styles.selected : null]}
                  key={option.value}
                  onPress={() => update({ type: option.value })}
                >
                  <Text style={[styles.optionText, isSelected ? styles.selectedText : null]}>{option.label}</Text>
                </PressableScale>
              );
            })}
          </View>

          {value.type === "times_per_day" ? (
            <Stepper label="Veces al día" max={MAX_TIMES_PER_DAY} onChange={(count) => update({ timesPerDay: count, times: suggestedTimes(count) })} value={value.timesPerDay} />
          ) : null}

          {value.type === "every_hours" ? (
            <View style={styles.group}>
              <Text style={styles.label}>Cada cuántas horas</Text>
              <SegmentedControl accessibilityLabel="Cada cuántas horas" onChange={(everyHours) => update({ everyHours })} options={HOURS_OPTIONS} value={value.everyHours} />
              <TimeField label="Primera toma" onChange={(firstTime) => update({ firstTime })} value={value.firstTime} />
              {isValidTime(firstTime) ? <Text style={styles.helper}>{`Tomas: ${spreadEveryHours(firstTime, value.everyHours).join(", ")}`}</Text> : null}
            </View>
          ) : null}

          {value.type === "weekdays" ? (
            <View style={styles.group}>
              <Text style={styles.label}>Días</Text>
              <View style={styles.wrap}>
                {WEEK_DAYS.map((day) => {
                  const isSelected = value.days.includes(day.value);
                  return (
                    <PressableScale
                      accessibilityLabel={day.name}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: isSelected }}
                      contentStyle={[styles.day, isSelected ? styles.selected : null]}
                      key={day.value}
                      onPress={() => toggleDay(day.value)}
                    >
                      <Text style={[styles.optionText, isSelected ? styles.selectedText : null]}>{day.short}</Text>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          ) : null}

          {value.type === "every_days" ? (
            <Stepper formatValue={(days) => `Cada ${days} días`} label="Cada cuántos días" max={30} min={2} onChange={(everyDays) => update({ everyDays })} value={value.everyDays} />
          ) : null}

          {usesTimeList ? (
            <View style={styles.group}>
              {value.times.map((time, index) => (
                <View key={index} style={styles.timeRow}>
                  <View style={styles.timeField}>
                    <TimeField label={value.times.length === 1 ? "Hora de la toma" : `Toma ${index + 1}`} onChange={(text) => setTime(index, text)} value={time} />
                  </View>
                  {value.type !== "times_per_day" && value.times.length > 1 ? (
                    <Button accessibilityLabel={`Quitar la toma ${index + 1}`} icon="close" onPress={() => update({ times: value.times.filter((_, position) => position !== index) })} title="Quitar" variant="secondary" />
                  ) : null}
                </View>
              ))}
              {canAddTime ? <Button accessibilityLabel="Agregar otra hora" icon="add" onPress={() => update({ times: [...value.times, ""] })} title="Agregar otra hora" variant="secondary" /> : null}
            </View>
          ) : null}

          <Stepper formatValue={formatUnits} label="Cantidad por toma" max={20} min={0.5} onChange={(dose) => update({ dose })} step={0.5} value={value.dose} />

          <View style={styles.group}>
            <Text style={styles.label}>Inicio</Text>
            <SegmentedControl accessibilityLabel="Fecha de inicio" onChange={(startChoice) => update({ startChoice })} options={START_OPTIONS} value={value.startChoice} />
            {value.startChoice === "other" ? (
              <TextField accessibilityLabel="Fecha de inicio" keyboardType="numbers-and-punctuation" label="Fecha de inicio" onChangeText={(startText) => update({ startText })} placeholder="DD/MM/AAAA" value={value.startText} />
            ) : null}
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>Duración del tratamiento</Text>
            <SegmentedControl accessibilityLabel="Duración del tratamiento" onChange={(duration) => update({ duration })} options={DURATION_OPTIONS} value={value.duration} />
            {value.duration === "days" ? (
              <Stepper formatValue={(days) => (days === 1 ? "1 día" : `${days} días`)} label="Número de días" max={365} onChange={(durationDays) => update({ durationDays })} value={value.durationDays} />
            ) : null}
            {value.duration === "until" ? (
              <TextField accessibilityLabel="Fecha final" keyboardType="numbers-and-punctuation" label="Última toma" onChangeText={(endText) => update({ endText })} placeholder="DD/MM/AAAA" value={value.endText} />
            ) : null}
          </View>

          <View style={styles.group}>
            <View style={styles.wrap}>
              {INSTRUCTION_PRESETS.map((preset) => {
                const isSelected = value.instructions === preset;
                return (
                  <PressableScale
                    accessibilityLabel={`Indicación: ${preset}`}
                    accessibilityRole="button"
                    contentStyle={[styles.chip, isSelected ? styles.selected : null]}
                    key={preset}
                    onPress={() => update({ instructions: preset })}
                  >
                    <Text style={[styles.optionText, isSelected ? styles.selectedText : null]}>{preset}</Text>
                  </PressableScale>
                );
              })}
            </View>
            <TextField accessibilityLabel="Indicaciones de la toma" label="Indicaciones (opcional)" maxLength={160} onChangeText={(instructions) => update({ instructions })} placeholder="Ej. Con el desayuno" value={value.instructions} />
          </View>
        </>
      ) : null}
    </View>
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
    section: { gap: theme.spacing.lg },
    group: { gap: theme.spacing.smd },
    label: theme.type.label,
    helper: theme.type.subhead,
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    option: { ...option, borderRadius: theme.radius.sm, justifyContent: "center", minHeight: 46, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
    optionText: theme.type.label,
    chip: { ...option, borderRadius: theme.radius.full, justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.md },
    day: { ...option, alignItems: "center", borderRadius: theme.radius.full, height: 48, justifyContent: "center", width: 48 },
    timeRow: { alignItems: "flex-end", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    timeField: { flexBasis: 140, flexGrow: 1 },
    selected: { backgroundColor: theme.colors.ink, borderColor: theme.colors.ink },
    selectedText: { color: theme.colors.onInk }
  };
});
