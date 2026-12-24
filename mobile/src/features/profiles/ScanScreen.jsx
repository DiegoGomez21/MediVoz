import { useRef, useState } from "react";
import { Linking, Platform, Text } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";

import { Button } from "../../components/Button";
import { Notice, Screen, Surface } from "../../components/Screen";
import { TextField } from "../../components/TextField";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles } from "../../theme";
import { joinNames } from "../../utils/format";
import { codeFrom, codeFromQr } from "./inviteCode";
import { linkPhone } from "./profilesService";

const QR_ONLY = { barcodeTypes: ["qr"] };

/** Conecta este celular con otro: con la cámara o escribiendo el código. */
export function ScanScreen({ onDone, onBack }) {
  const styles = useStyles();
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState("");
  const [isLinking, setIsLinking] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  // La cámara avisa varias veces por segundo del mismo código: cada uno se intenta una sola vez.
  const lastScanned = useRef(null);

  const link = async (code, wrongCodeMessage) => {
    if (!code) {
      setErrorMessage(wrongCodeMessage);
      return;
    }
    setIsLinking(true);
    setErrorMessage(null);
    try {
      const people = await linkPhone(code);
      notifySuccess();
      showToast({ message: `Listo: ya ves a ${joinNames(people.map((person) => person.name))}`, tone: "success" });
      onDone();
    } catch (error) {
      setErrorMessage(error.message);
      setIsLinking(false);
    }
  };

  const linkTyped = () => link(codeFrom(typed), "El código tiene 8 letras y números. Revísalo.");
  const onScanned = ({ data }) => {
    if (data !== lastScanned.current) {
      lastScanned.current = data;
      void link(codeFromQr(data), "Ese código no es de MediVoz. Busca el que muestra el otro celular.");
    }
  };

  return (
    <Screen description="En el otro celular abre MediVoz, entra en Ajustes y toca «Mis datos y celulares»." hideSettings onBack={onBack} title="Conectar con otro celular">
      {errorMessage ? <Notice>{errorMessage}</Notice> : null}
      <Surface style={styles.group}>
        {permission?.granted ? (
          <>
            <Text style={styles.label}>Apunta la cámara al código</Text>
            <CameraView barcodeScannerSettings={QR_ONLY} facing="back" onBarcodeScanned={isLinking ? undefined : onScanned} style={styles.camera} />
          </>
        ) : permission && !permission.canAskAgain ? (
          <>
            <Text style={styles.text}>MediVoz no puede usar la cámara. Actívala en los ajustes del celular o escribe el código.</Text>
            {Platform.OS === "web" ? null : <Button accessibilityLabel="Abrir los ajustes del celular" icon="settings-outline" onPress={() => Linking.openSettings()} title="Abrir ajustes" variant="secondary" />}
          </>
        ) : (
          <Button accessibilityLabel="Usar la cámara" icon="camera" onPress={requestPermission} size="lg" title="Usar la cámara" />
        )}
      </Surface>
      <Surface style={styles.group}>
        <TextField
          accessibilityLabel="Código"
          autoCapitalize="characters"
          autoCorrect={false}
          helper="Son las 8 letras y números debajo del cuadro."
          label="O escribe el código"
          maxLength={12}
          onChangeText={setTyped}
          onSubmitEditing={linkTyped}
          placeholder="ABCD-2345"
          value={typed}
        />
        <Button accessibilityLabel="Conectar" icon="link" loading={isLinking} onPress={linkTyped} title={isLinking ? "Conectando..." : "Conectar"} variant="secondary" />
      </Surface>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  group: { gap: theme.spacing.md },
  label: theme.type.bodyStrong,
  text: theme.type.body,
  camera: { aspectRatio: 1, borderRadius: theme.radius.sm, overflow: "hidden", width: "100%" }
}));
