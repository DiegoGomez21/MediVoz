import { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { getProfile, ROLES, setProfile } from "../../profile/profileStore";
import { makeStyles, useTheme } from "../../theme";
import { useHardwareBack } from "../../utils/useHardwareBack";
import { createProfile, getProfiles } from "./profilesService";
import { ScanScreen } from "./ScanScreen";

function Choice({ icon, title, description, accessibilityLabel, onPress }) {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <PressableScale accessibilityLabel={accessibilityLabel} accessibilityRole="button" contentStyle={[styles.choice, theme.surfaceBorder]} onPress={onPress}>
      <Ionicons color={theme.colors.brand} name={icon} size={28} />
      <View style={styles.choiceText}>
        <Text style={styles.choiceTitle}>{title}</Text>
        {description ? <Text style={styles.choiceDescription}>{description}</Text> : null}
      </View>
      <Ionicons color={theme.colors.inkMuted} name="chevron-forward" size={22} />
    </PressableScale>
  );
}

/** Pregunta quién usa el celular y, después, de quién son los medicamentos. */
export function ProfileScreen({ onDone, onBack, startAtPeople = false }) {
  const styles = useStyles();
  const [role, setRole] = useState(startAtPeople ? getProfile().role : null);
  const [isScanning, setIsScanning] = useState(false);
  const [people, setPeople] = useState(null);
  const [name, setName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadPeople = () => {
    setErrorMessage("");
    getProfiles().then(setPeople).catch((error) => setErrorMessage(error.message));
  };
  useEffect(loadPeople, []);

  const choose = (person) => {
    setProfile(role, person);
    onDone();
  };

  const add = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMessage("Escribe un nombre.");
      return;
    }
    setIsSaving(true);
    try {
      choose(await createProfile(cleanName, role));
    } catch (error) {
      setErrorMessage(error.message);
      setIsSaving(false);
    }
  };

  useHardwareBack(isScanning || (role !== null && !startAtPeople), () => (isScanning ? setIsScanning(false) : setRole(null)));

  if (isScanning) {
    return <ScanScreen onBack={() => setIsScanning(false)} onDone={onDone} />;
  }

  const scanChoice = (
    <Choice accessibilityLabel="Conectar con otro celular" description="Si las medicinas ya están en otro celular." icon="qr-code-outline" onPress={() => setIsScanning(true)} title="Conectar con otro celular" />
  );

  if (!role) {
    return (
      <Screen hideSettings onBack={onBack}>
        {onBack ? null : (
          <View style={styles.brand}>
            <Image accessibilityIgnoresInvertColors alt="" source={require("../../../assets/logo.png")} style={styles.logo} />
            <Text style={styles.brandName}>MediVoz</Text>
          </View>
        )}
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>¿Quién usa este celular?</Text>
          <Text style={styles.subtitle}>Así MediVoz te muestra lo que necesitas.</Text>
        </View>
        <View style={styles.list}>
          {ROLES.map((option) => (
            <Choice accessibilityLabel={option.label} description={option.description} icon={option.icon} key={option.value} onPress={() => setRole(option.value)} title={option.label} />
          ))}
          {scanChoice}
        </View>
      </Screen>
    );
  }

  // Quien solo consulta a alguien no puede llevar sus medicinas; el familiar puede mirar a cualquiera.
  const listed = (people ?? []).filter((person) => role === "family" || person.role !== "family");
  // Sin lista solo se pide un nombre: el botón sigue adelante en vez de "agregar" a alguien.
  const addLabel = listed.length > 0 ? "Agregar" : "Continuar";

  return (
    <Screen hideSettings onBack={startAtPeople ? onBack : () => setRole(null)} title={ROLES.find((option) => option.value === role).question}>
      {errorMessage ? <Notice onRetry={people ? null : loadPeople}>{errorMessage}</Notice> : null}
      <View style={styles.list}>
        {listed.map((person) => (
          <Choice accessibilityLabel={`Elegir a ${person.name}`} icon="person-circle-outline" key={person.id} onPress={() => choose(person)} title={person.name} />
        ))}
        {role === "patient" ? null : scanChoice}
      </View>
      {role === "family" ? <Text style={styles.subtitle}>Pide que te muestren su código: en el otro celular, Ajustes, «Mis datos y celulares», «Un familiar».</Text> : null}
      {people && role !== "family" ? (
        <Surface style={styles.list}>
          <TextField autoCapitalize="words" label={listed.length > 0 ? "Otra persona" : "Nombre"} accessibilityLabel="Nombre" maxLength={80} onChangeText={setName} placeholder="Por ejemplo, María" value={name} />
          <Button accessibilityLabel={addLabel} disabled={isSaving} icon={listed.length > 0 ? "add" : "arrow-forward"} onPress={add} title={isSaving ? "Guardando..." : addLabel} />
        </Surface>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  list: { gap: theme.spacing.smd },
  brand: { alignItems: "center", flexDirection: "row", gap: theme.spacing.smd, paddingVertical: theme.spacing.md },
  logo: { borderRadius: 18, height: 64, width: 64 },
  brandName: { ...theme.type.display, color: theme.colors.onCanvas },
  heading: { gap: theme.spacing.xs },
  title: { ...theme.type.display, color: theme.colors.onCanvas },
  subtitle: { ...theme.type.subhead, color: theme.colors.onCanvasMuted },
  choice: {
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    flexDirection: "row",
    gap: theme.spacing.smd,
    minHeight: 76,
    padding: theme.spacing.md
  },
  choiceText: { flex: 1, gap: theme.spacing.xs },
  choiceTitle: theme.type.bodyStrong,
  choiceDescription: theme.type.subhead
}));
