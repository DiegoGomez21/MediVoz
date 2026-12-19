import { Linking, Platform, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "../../components/Button";
import { makeStyles, useTheme } from "../../theme";
import { useMicrophoneTestViewModel } from "../voice/useMicrophoneTestViewModel";

const LEVEL_TEXT = {
  ok: "Se oyó tu voz con buen volumen.",
  low: "Se oyó muy bajo. Habla más cerca del teléfono.",
  silent: "El micrófono no está captando sonido. Desliza desde arriba y revisa que «Acceso al micrófono» esté activado, y cierra otras apps que lo usen.",
  unmeasured: "Este teléfono no informa el volumen. La llamada escuchará unos segundos y tendrás el botón «Enviar ya»."
};

function Check({ passed, warning, children }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.check}>
      <Ionicons
        color={passed ? theme.colors.teal : warning ? theme.colors.inkMuted : theme.colors.coral}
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

  return (
    <View style={styles.group}>
      <Text style={styles.label}>Prueba del micrófono</Text>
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
          disabled={test.phase === "transcribing"}
          icon="mic-outline"
          loading={test.phase === "transcribing"}
          onPress={test.start}
          title={test.phase === "transcribing" ? "Transcribiendo..." : "Probar el micrófono"}
          variant="secondary"
        />
      )}
      {test.phase === "idle" ? <Text style={styles.helper}>Pide el permiso del micrófono, graba unos segundos y comprueba que el servidor te entienda.</Text> : null}
      {result && test.phase === "done" ? (
        <View style={styles.group}>
          {result.permission ? (
            <Check passed>Permiso del micrófono concedido.</Check>
          ) : (
            <>
              <Check>MediVoz no tiene permiso para usar el micrófono. Actívalo en los ajustes del teléfono: Aplicaciones, Expo Go, Permisos, Micrófono.</Check>
              {Platform.OS === "web" ? null : (
                <Button accessibilityLabel="Abrir los ajustes del teléfono" icon="settings-outline" onPress={() => Linking.openSettings()} title="Abrir los ajustes del teléfono" variant="secondary" />
              )}
            </>
          )}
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
  label: theme.type.label,
  helper: theme.type.subhead,
  prompt: theme.type.bodyStrong,
  summary: { ...theme.type.bodyStrong, color: theme.colors.teal },
  check: { alignItems: "flex-start", flexDirection: "row", gap: theme.spacing.sm },
  checkText: { ...theme.type.body, flex: 1 },
  meter: { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.sm, height: 14, overflow: "hidden" },
  meterFill: { backgroundColor: theme.colors.teal, height: "100%" }
}));
