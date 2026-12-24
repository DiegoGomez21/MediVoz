import { useCallback, useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { onDataChanged } from "../../api/client";
import { Button, ConfirmButton } from "../../components/Button";
import { SegmentedControl } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { notifySuccess, tapLight } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { isReadOnly, otherPersonOf, useProfile } from "../../profile/profileStore";
import { makeStyles, useTheme } from "../../theme";
import { formatClock } from "../../utils/format";
import { useRetry } from "../../utils/useRetry";
import { MedicalProfile } from "./MedicalProfile";
import { COMMON_SYMPTOMS, createSymptom, deleteSymptom, getMedical, getSymptoms, INTENSITIES, isUrgent } from "./symptomsService";

const FIRST_SHOWN = 10;
const MORE_SHOWN = 30;

const intensityLabel = (value) => INTENSITIES.find((option) => option.value === value)?.label;

function whenText(isoDate) {
  return `${new Date(isoDate).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" })}, ${formatClock(isoDate)}`;
}

function NewSymptom({ other }) {
  const styles = useStyles();
  const [name, setName] = useState("");
  const [intensity, setIntensity] = useState(null);
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const save = async () => {
    if (!name.trim()) {
      setErrorMessage("Toca un síntoma o escríbelo.");
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await createSymptom({ name: name.trim(), intensity, note: note.trim() || null });
      setName("");
      setIntensity(null);
      setNote("");
      notifySuccess();
      showToast({ message: "Síntoma anotado", tone: "success" });
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Surface style={styles.group}>
      <Text accessibilityRole="header" style={styles.title}>{other ? `¿Qué siente ${other}?` : "¿Qué sientes?"}</Text>
      <View style={styles.chips}>
        {COMMON_SYMPTOMS.map((symptom) => {
          const isSelected = symptom === name;
          return (
            <PressableScale
              accessibilityLabel={symptom}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              contentStyle={[styles.chip, isSelected ? styles.chipSelected : null]}
              key={symptom}
              onPress={() => {
                tapLight();
                setName(symptom);
              }}
            >
              <Text style={[styles.chipText, isSelected ? styles.chipTextSelected : null]}>{symptom}</Text>
            </PressableScale>
          );
        })}
      </View>
      <TextField accessibilityLabel="Síntoma" label="U otra cosa" maxLength={80} onChangeText={setName} placeholder="Por ejemplo, dolor en la rodilla" value={name} />
      {name.trim() ? (
        <>
          <View style={styles.field}>
            <Text style={styles.label}>¿Qué tan fuerte?</Text>
            <SegmentedControl accessibilityLabel="Qué tan fuerte es" onChange={setIntensity} options={INTENSITIES} value={intensity} />
          </View>
          {isUrgent(name, intensity) ? <Notice>Si empezó de repente o es muy fuerte, no esperes: llama al 123.</Notice> : null}
          <TextField accessibilityLabel="Nota" label="Algo más para el médico (opcional)" maxLength={300} multiline onChangeText={setNote} placeholder="Por ejemplo, después de almorzar" value={note} />
        </>
      ) : null}
      {errorMessage ? <Notice>{errorMessage}</Notice> : null}
      <Button accessibilityLabel="Anotar síntoma" icon="add" loading={isSaving} onPress={save} title={isSaving ? "Guardando..." : "Anotar"} />
    </Surface>
  );
}

/** Síntomas y datos médicos de la persona elegida. El familiar solo los consulta. */
export function HealthScreen({ onBack }) {
  const theme = useTheme();
  const styles = useStyles();
  const profile = useProfile();
  const other = otherPersonOf(profile);
  const readOnly = isReadOnly(profile);
  const [data, setData] = useState(null);
  // Los más recientes primero: dibujar cientos de una vez congela un celular modesto y aleja los datos médicos.
  const [shown, setShown] = useState(FIRST_SHOWN);
  const [errorMessage, setErrorMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const [symptoms, medical] = await Promise.all([getSymptoms(), getMedical()]);
      setData({ symptoms, medical });
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error.message);
    }
  }, []);
  // Guardar o borrar avisa a todas las pantallas; esta se vuelve a cargar con ese mismo aviso.
  useEffect(() => {
    void load();
    return onDataChanged(load);
  }, [load]);
  useRetry(errorMessage, load);

  const remove = async (symptom) => {
    try {
      await deleteSymptom(symptom.id);
      showToast({ message: "Síntoma borrado" });
    } catch (error) {
      setErrorMessage(error.message);
    }
  };

  return (
    <Screen backLabel="Volver" onBack={onBack} title={other ? `Salud de ${other}` : "Tu salud"}>
      <PressableScale accessibilityLabel="Llamar al 123 por una emergencia" accessibilityRole="button" contentStyle={styles.emergency} onPress={() => Linking.openURL("tel:123")}>
        <Ionicons color={theme.colors.alert} name="call" size={22} />
        <Text style={styles.emergencyText}>¿Es una emergencia? Llama al 123</Text>
      </PressableScale>

      {errorMessage ? <Notice onRetry={load}>{errorMessage}</Notice> : null}
      {readOnly ? null : <NewSymptom other={other} />}

      {data ? (
        <>
          <Surface style={styles.group}>
            <Text accessibilityRole="header" style={styles.title}>Últimos 30 días</Text>
            {data.symptoms.length === 0 ? <Text style={styles.text}>No hay síntomas anotados.</Text> : null}
            {data.symptoms.slice(0, shown).map((symptom) => (
              <View key={symptom.id} style={styles.symptom}>
                <Text style={styles.label}>{symptom.intensity ? `${symptom.name}, ${intensityLabel(symptom.intensity).toLowerCase()}` : symptom.name}</Text>
                <Text style={styles.helper}>{whenText(symptom.occurred_at)}</Text>
                {symptom.note ? <Text style={styles.text}>{symptom.note}</Text> : null}
                {readOnly ? null : <ConfirmButton accessibilityLabel={`Borrar ${symptom.name}`} confirmTitle="Sí, borrar" icon="trash-outline" onConfirm={() => remove(symptom)} style={styles.remove} title="Borrar" />}
              </View>
            ))}
            {data.symptoms.length > shown ? <Button accessibilityLabel="Ver más síntomas" onPress={() => setShown(shown + MORE_SHOWN)} title={`Ver más (${data.symptoms.length - shown})`} variant="secondary" /> : null}
          </Surface>
          <MedicalProfile medical={data.medical} readOnly={readOnly} />
        </>
      ) : errorMessage ? null : <Text style={styles.note}>Cargando...</Text>}
      <Text style={styles.note}>Estas notas son para mostrárselas al médico. MediVoz no da diagnósticos.</Text>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  group: { boxShadow: theme.shadows.card, gap: theme.spacing.md },
  field: { gap: theme.spacing.sm },
  title: theme.type.title,
  label: theme.type.bodyStrong,
  text: theme.type.body,
  helper: theme.type.subhead,
  note: { ...theme.type.subhead, color: theme.colors.onCanvasMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  chip: { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.isHighContrast ? theme.colors.ink : "transparent", borderRadius: theme.radius.sm, borderWidth: 2, justifyContent: "center", minHeight: 48, paddingHorizontal: theme.spacing.md },
  chipSelected: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  chipText: theme.type.label,
  chipTextSelected: { color: theme.colors.onInk },
  symptom: { borderTopColor: theme.colors.separator, borderTopWidth: 1, gap: theme.spacing.xs, paddingTop: theme.spacing.md },
  remove: { alignSelf: "flex-start", marginTop: theme.spacing.xs },
  emergency: { alignItems: "center", backgroundColor: theme.colors.alertSoft, borderCurve: "continuous", borderRadius: theme.radius.sm, flexDirection: "row", gap: theme.spacing.sm, minHeight: 52, paddingHorizontal: theme.spacing.md },
  emergencyText: { ...theme.type.bodyStrong, color: theme.colors.alert, flex: 1 }
}));
