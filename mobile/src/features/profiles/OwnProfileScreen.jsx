import { useState } from "react";
import { Text } from "react-native";

import { Button } from "../../components/Button";
import { Notice, Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { setProfile } from "../../profile/profileStore";
import { makeStyles } from "../../theme";
import { createProfile } from "./profilesService";

/** El cuidador también se cuida: crea su propia persona, aparte de las que atiende. */
export function OwnProfileScreen({ onDone, onBack }) {
  const styles = useStyles();
  const [name, setName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const save = async () => {
    if (!name.trim()) {
      setErrorMessage("Escribe tu nombre.");
      return;
    }
    setIsSaving(true);
    try {
      setProfile("caregiver", await createProfile(name.trim(), "patient"));
      onDone();
    } catch (error) {
      setErrorMessage(error.message);
      setIsSaving(false);
    }
  };

  return (
    <Screen description="Tus síntomas, datos médicos y medicinas, aparte de las personas que cuidas." hideSettings onBack={onBack} title="Tu salud también cuenta">
      {errorMessage ? <Notice>{errorMessage}</Notice> : null}
      <Surface style={styles.group}>
        <TextField accessibilityLabel="Tu nombre" autoCapitalize="words" label="¿Cómo te llamas?" maxLength={80} onChangeText={setName} placeholder="Por ejemplo, Ana" value={name} />
        <Text style={styles.helper}>Las personas que cuidas no lo ven.</Text>
        <Button accessibilityLabel="Continuar" icon="arrow-forward" loading={isSaving} onPress={save} title={isSaving ? "Guardando..." : "Continuar"} />
      </Surface>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  group: { gap: theme.spacing.md },
  helper: theme.type.subhead
}));
