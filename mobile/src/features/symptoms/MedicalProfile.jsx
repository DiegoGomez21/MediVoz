import { useState } from "react";
import { Text, View } from "react-native";

import { Button } from "../../components/Button";
import { SegmentedControl } from "../../components/Controls";
import { Notice, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles } from "../../theme";
import { BLOOD_TYPES, formatBirthDate, parseBirthDate, saveMedical } from "./symptomsService";

const TEXT_FIELDS = [
  { key: "allergies", label: "Alergias", placeholder: "Por ejemplo, penicilina", maxLength: 500, multiline: true },
  { key: "conditions", label: "Enfermedades", placeholder: "Por ejemplo, presión alta", maxLength: 500, multiline: true },
  { key: "emergency_name", label: "A quién llamar en una emergencia", placeholder: "Nombre", maxLength: 80 },
  { key: "emergency_phone", label: "Teléfono de esa persona", placeholder: "300 123 4567", maxLength: 20, keyboardType: "phone-pad" }
];

function MedicalForm({ medical, onClose }) {
  const styles = useStyles();
  const [birth, setBirth] = useState(formatBirthDate(medical.birth_date));
  const [form, setForm] = useState(medical);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const change = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    const birthDate = parseBirthDate(birth);
    if (birthDate === undefined) {
      setErrorMessage("Escribe la fecha así: 2/5/1948.");
      return;
    }
    if (!/^[0-9+ ()-]*$/.test(form.emergency_phone ?? "")) {
      setErrorMessage("El teléfono solo lleva números.");
      return;
    }
    setIsSaving(true);
    try {
      await saveMedical({ ...form, birth_date: birthDate });
      notifySuccess();
      showToast({ message: "Datos médicos guardados", tone: "success" });
      onClose();
    } catch (error) {
      setErrorMessage(error.message);
      setIsSaving(false);
    }
  };

  return (
    <Surface style={styles.group}>
      <Text accessibilityRole="header" style={styles.title}>Datos médicos</Text>
      <Text style={styles.helper}>Llena solo lo que quieras.</Text>
      <TextField accessibilityLabel="Fecha de nacimiento" keyboardType="numbers-and-punctuation" label="Fecha de nacimiento" maxLength={10} onChangeText={setBirth} placeholder="día/mes/año" value={birth} />
      <View style={styles.field}>
        <Text style={styles.label}>Tipo de sangre</Text>
        <SegmentedControl accessibilityLabel="Tipo de sangre" onChange={change("blood_type")} options={BLOOD_TYPES} value={form.blood_type} />
      </View>
      {TEXT_FIELDS.map(({ key, ...field }) => <TextField accessibilityLabel={field.label} key={key} onChangeText={change(key)} value={form[key] ?? ""} {...field} />)}
      {errorMessage ? <Notice>{errorMessage}</Notice> : null}
      <Button accessibilityLabel="Guardar datos médicos" icon="checkmark" loading={isSaving} onPress={save} title={isSaving ? "Guardando..." : "Guardar"} />
      <Button accessibilityLabel="Cancelar" disabled={isSaving} onPress={onClose} title="Cancelar" variant="secondary" />
    </Surface>
  );
}

/** Lo que un médico pregunta primero. Al familiar se le muestra sin poder cambiarlo. */
export function MedicalProfile({ medical, readOnly }) {
  const styles = useStyles();
  const [isEditing, setIsEditing] = useState(false);

  if (isEditing) {
    return <MedicalForm medical={medical} onClose={() => setIsEditing(false)} />;
  }

  const rows = [
    { label: "Fecha de nacimiento", value: formatBirthDate(medical.birth_date) },
    { label: "Tipo de sangre", value: medical.blood_type },
    ...TEXT_FIELDS.map((field) => ({ label: field.label, value: medical[field.key] }))
  ].filter((row) => row.value);
  const isEmpty = rows.length === 0;

  return (
    <Surface style={styles.group}>
      <Text accessibilityRole="header" style={styles.title}>Datos médicos</Text>
      {isEmpty ? <Text style={styles.text}>{readOnly ? "Todavía no hay datos médicos." : "Alergias, enfermedades y a quién llamar. Sirven en una consulta o una emergencia."}</Text> : null}
      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <Text style={styles.helper}>{row.label}</Text>
          <Text selectable style={styles.label}>{row.value}</Text>
        </View>
      ))}
      {readOnly ? null : <Button accessibilityLabel="Editar datos médicos" icon="create-outline" onPress={() => setIsEditing(true)} title={isEmpty ? "Llenar datos médicos" : "Editar"} variant="secondary" />}
    </Surface>
  );
}

const useStyles = makeStyles((theme) => ({
  group: { boxShadow: theme.shadows.card, gap: theme.spacing.md },
  field: { gap: theme.spacing.sm },
  row: { gap: 2 },
  title: theme.type.title,
  label: theme.type.bodyStrong,
  text: theme.type.body,
  helper: theme.type.subhead
}));
