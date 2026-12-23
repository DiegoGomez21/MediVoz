import { Linking, Platform, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { SegmentedControl } from "../../components/Controls";
import { MICROPHONES, updateSetting, useSettings } from "../../settings/settingsStore";
import { makeStyles, useTheme } from "../../theme";
import { useMicrophoneTestViewModel } from "../voice/useMicrophoneTestViewModel";

const LEVEL_TEXT = {
  ok: "Se oyó tu voz con buen volumen.",
  low: "Se oyó muy bajo. Habla más cerca del micrófono.",
  silent: "El micrófono no está captando sonido. Desliza desde arriba y revisa que «Acceso al micrófono» esté activado, y cierra otras apps que lo usen.",
  unmeasured: "Este teléfono no informa el volumen. La llamada escuchará unos segundos y tendrás el botón «Ya terminé»."
};

function Check({ passed, warning, children }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.check}>
      <Ionicons
        color={passed ? theme.colors.brand : warning ? theme.colors.inkMuted : theme.colors.alert}
        name={passed ? "checkmark-circle" : warning ? "information-circle" : "alert-circle"}
        size={24}
      />
      <Text style={styles.checkText}>{children}</Text>
    </View>
  );
}

export function MicrophoneTest() {
  const styles = useStyles();
  const test = useMicrophoneTestViewModel();
  const { result } = test;
  const { microphone } = useSettings();
  const isBusy = test.phase === "opening" || test.phase === "transcribing";

  return (
    <View style={styles.group}>
      {/* En la web, el navegador decide el micrófono. */}
      {Platform.OS === "web" || isBusy || test.phase === "listening" ? null : (
        <>
          <SegmentedControl accessibilityLabel="Por dónde te escucha MediVoz" onChange={(value) => updateSetting("microphone", value)} options={MICROPHONES} value={microphone} />
          {microphone === "bluetooth" ? <Text style={styles.helper}>Conecta tus audífonos en los ajustes de Bluetooth del celular. Si se apagan, te escucho por el celular.</Text> : null}
        </>
      )}
      {test.phase === "listening" ? (
        <>
          <Text style={styles.prompt}>Di en voz alta: «Ya me tomé el losartán».</Text>
          <View accessibilityLabel="Nivel del micrófono" style={styles.meter}>
            <View style={[styles.meterFill, { width: `${Math.round(test.audioLevel * 100)}%` }]} />
          </View>
          <Button accessibilityLabel="Terminar la prueba" icon="stop-circle-outline" onPress={test.finish} title="Terminar la prueba" variant="secondary" />
        </>
      ) : (
        <Button
          accessibilityLabel="Probar el micrófono"
          disabled={isBusy}
          icon="mic-outline"
          loading={isBusy}
          onPress={test.start}
          title={test.phase === "opening" ? "Abriendo el micrófono..." : test.phase === "transcribing" ? "Escuchando la grabación..." : "Probar el micrófono"}
          variant="secondary"
        />
      )}
      {test.phase === "idle" ? <Text style={styles.helper}>Graba unos segundos y te muestra si MediVoz te escucha y te entiende.</Text> : null}
      {result && test.phase === "done" ? (
        <View style={styles.group}>
          {result.permission ? (
            <Check passed>MediVoz puede usar el micrófono.</Check>
          ) : (
            <>
              <Check>MediVoz no tiene permiso para usar el micrófono. Actívalo en los ajustes del teléfono: Aplicaciones, MediVoz (o Expo Go), Permisos, Micrófono.</Check>
              {Platform.OS === "web" ? null : (
                <Button accessibilityLabel="Abrir los ajustes del teléfono" icon="settings-outline" onPress={() => Linking.openSettings()} title="Abrir los ajustes del teléfono" variant="secondary" />
              )}
            </>
          )}
          {result.source ? (
            <Check passed={Boolean(result.source.headset)}>
              {result.source.headset ? `Te escuché por «${result.source.headset}».` : "No encontré audífonos Bluetooth con micrófono, así que usé el del celular. Conéctalos y prueba otra vez."}
            </Check>
          ) : null}
          {result.level ? (
            <Check passed={result.level === "ok"} warning={result.level === "unmeasured"}>
              {LEVEL_TEXT[result.level]}
            </Check>
          ) : null}
          {result.text ? <Check passed>{`Entendí: «${result.text}»`}</Check> : null}
          {result.error ? <Check>{result.error}</Check> : null}
          {test.ok ? <Text style={styles.summary}>Todo funciona. Ya puedes hablar con MediVoz.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  group: { gap: theme.spacing.smd },
  helper: theme.type.subhead,
  prompt: theme.type.bodyStrong,
  summary: { ...theme.type.bodyStrong, color: theme.colors.brand },
  check: { alignItems: "flex-start", flexDirection: "row", gap: theme.spacing.sm },
  checkText: { ...theme.type.body, flex: 1 },
  meter: { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.sm, height: 14, overflow: "hidden" },
  meterFill: { backgroundColor: theme.colors.brand, height: "100%" }
}));
