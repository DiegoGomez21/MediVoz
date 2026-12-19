import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button, ConfirmButton } from "../../components/Button";
import { SegmentedControl, SwitchRow } from "../../components/Controls";
import { Notice, Screen, Section, Surface } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { PERFORMANCE_PROFILES, resetSettings, SPEECH_RATES, TEXT_SIZES, updateSetting, useSettings } from "../../settings/settingsStore";
import { makeStyles, useTheme } from "../../theme";
import { formatCount, formatLongDate } from "../../utils/format";
import { useCatalogStatusViewModel } from "../catalog/useCatalogStatusViewModel";
import { useHealthViewModel } from "../health/useHealthViewModel";
import { speak } from "../voice/voiceService";
import { MicrophoneTest } from "./MicrophoneTest";

const APP_VERSION = "0.1.0";
const VOICE_SAMPLE = "Hola, soy MediVoz. Así sonarán mis respuestas.";

function catalogSummary(status) {
  if (!status || status.total === 0) {
    return "El catálogo está vacío.";
  }
  const count = `${formatCount(status.total, "medicamento", "medicamentos")} del CUM.`;
  if (status.source !== "official") {
    return `${count} Versión incluida con la app.`;
  }
  return `${count} Actualizado desde la fuente oficial${status.updated_at ? ` el ${formatLongDate(status.updated_at)}` : ""}.`;
}

export function SettingsScreen({ onBack }) {
  const settings = useSettings();
  const theme = useTheme();
  const styles = useStyles();
  const catalog = useCatalogStatusViewModel();
  const health = useHealthViewModel();
  const profile = PERFORMANCE_PROFILES.find((option) => option.value === settings.performance);

  const updateCatalog = async () => {
    const status = await catalog.updateFromOfficialSource();
    if (status) {
      notifySuccess();
      showToast({ message: `Catálogo actualizado: ${formatCount(status.total, "medicamento", "medicamentos")}`, tone: "success" });
    }
  };

  const restoreDefaults = () => {
    resetSettings();
    showToast({ message: "Ajustes restablecidos" });
  };

  return (
    <Screen description="Adapta MediVoz a tu vista, tu oído y tu celular." hideSettings onBack={onBack} title="Ajustes">
      <Section title="Lectura">
        <Surface style={styles.card}>
          <View style={styles.group}>
            <Text style={styles.label}>Tamaño del texto</Text>
            <SegmentedControl accessibilityLabel="Tamaño del texto" onChange={(value) => updateSetting("textSize", value)} options={TEXT_SIZES} value={settings.textSize} />
            <Text style={styles.preview}>Así se verá el texto de tus medicamentos.</Text>
          </View>
          <SwitchRow
            description="Negro sobre blanco y bordes marcados."
            label="Alto contraste"
            onValueChange={(value) => updateSetting("highContrast", value)}
            value={settings.highContrast}
          />
        </Surface>
      </Section>

      <Section title="Movimiento y rendimiento">
        <Surface style={styles.card}>
          <View style={styles.group}>
            <Text style={styles.label}>Perfil de rendimiento</Text>
            <SegmentedControl accessibilityLabel="Perfil de rendimiento" onChange={(value) => updateSetting("performance", value)} options={PERFORMANCE_PROFILES} value={settings.performance} />
            <Text style={styles.helper}>{profile?.description}</Text>
            {settings.performance === "fluido" && theme.motionLevel === "reduced" ? (
              <Text style={styles.helper}>Tu celular pide reducir el movimiento, así que MediVoz solo usa transiciones suaves.</Text>
            ) : null}
          </View>
          <SwitchRow
            description="Vibra al confirmar una toma o guardar."
            label="Vibración"
            onValueChange={(value) => updateSetting("hapticsEnabled", value)}
            value={settings.hapticsEnabled}
          />
        </Surface>
      </Section>

      <Section title="Voz">
        <Surface style={styles.card}>
          <SwitchRow
            description="MediVoz lee en voz alta sus respuestas."
            label="Respuestas habladas"
            onValueChange={(value) => updateSetting("speechEnabled", value)}
            value={settings.speechEnabled}
          />
          <View style={styles.group}>
            <Text style={styles.label}>Velocidad de la voz</Text>
            <SegmentedControl accessibilityLabel="Velocidad de la voz" onChange={(value) => updateSetting("speechRate", value)} options={SPEECH_RATES} value={settings.speechRate} />
          </View>
          <Button accessibilityLabel="Probar la voz" icon="volume-high" onPress={() => speak(VOICE_SAMPLE)} title="Probar la voz" variant="secondary" />
          <SwitchRow
            description="Lo que dices pasa por un modelo de IA de OpenCode para entenderte y hacer lo que pides. Tu voz se transcribe en el servidor. Nada se guarda."
            label="Usar IA para entender mejor"
            onValueChange={(value) => updateSetting("aiEnabled", value)}
            value={settings.aiEnabled}
          />
          <MicrophoneTest />
        </Surface>
      </Section>

      <Section title="Catálogo de medicamentos">
        <Surface style={styles.card}>
          <Text style={styles.body}>{catalog.isLoading ? "Consultando el catálogo..." : catalogSummary(catalog.status)}</Text>
          <Text style={styles.helper}>Los nombres provienen del Código Único de Medicamentos del INVIMA (Datos Abiertos Colombia). Sirven para identificar el medicamento; no reemplazan la fórmula médica.</Text>
          {catalog.errorMessage ? <Notice>{catalog.errorMessage}</Notice> : null}
          <Button
            accessibilityLabel="Actualizar catálogo desde la fuente oficial"
            icon="cloud-download-outline"
            loading={catalog.isUpdating}
            onPress={updateCatalog}
            title={catalog.isUpdating ? "Actualizando..." : "Actualizar catálogo"}
            variant="secondary"
          />
          {catalog.isUpdating ? <Text style={styles.helper}>La descarga puede tardar cerca de un minuto. Necesita internet.</Text> : null}
        </Surface>
      </Section>

      <Section title="Conexión">
        <Surface style={styles.card}>
          <View style={styles.status}>
            <Ionicons
              color={health.isConnected ? theme.colors.teal : health.isChecking ? theme.colors.inkMuted : theme.colors.coral}
              name={health.isConnected ? "checkmark-circle" : health.isChecking ? "ellipsis-horizontal-circle" : "alert-circle"}
              size={26}
            />
            <Text style={styles.statusText}>{health.isChecking ? "Verificando la conexión..." : health.isConnected ? "Conectado al servidor de MediVoz" : "Sin conexión con el servidor"}</Text>
          </View>
          <Text selectable style={styles.helper}>{health.apiUrl}</Text>
          {health.errorMessage ? <Notice>{health.errorMessage}</Notice> : null}
          <Button accessibilityLabel="Probar la conexión con el servidor" disabled={health.isChecking} icon="refresh" onPress={health.checkConnection} title="Probar conexión" variant="secondary" />
        </Surface>
      </Section>

      <Section title="Acerca de">
        <Surface style={styles.card}>
          <Text style={styles.body}>{`MediVoz ${APP_VERSION}`}</Text>
          <Text style={styles.helper}>Asistente para la gestión de medicamentos en el hogar. Proyecto de grado, Universidad Industrial de Santander.</Text>
          <ConfirmButton accessibilityLabel="Restablecer ajustes" confirmTitle="Confirmar restablecer" icon="refresh-circle-outline" onConfirm={restoreDefaults} title="Restablecer ajustes" />
        </Surface>
      </Section>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  card: { gap: theme.spacing.mdl, padding: theme.spacing.mdl },
  group: { gap: theme.spacing.smd },
  label: theme.type.label,
  helper: theme.type.subhead,
  body: theme.type.body,
  preview: { ...theme.type.body, backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.sm, padding: theme.spacing.smd },
  status: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  statusText: { ...theme.type.bodyStrong, flex: 1 }
}));
