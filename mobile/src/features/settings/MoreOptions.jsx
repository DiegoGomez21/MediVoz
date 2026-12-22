import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button, ConfirmButton } from "../../components/Button";
import { SegmentedControl, SwitchRow } from "../../components/Controls";
import { Disclosure, Notice, Screen } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { ALARM_WAITS, PERFORMANCE_PROFILES, resetSettings, SPEECH_RATES, updateSetting, useSettings } from "../../settings/settingsStore";
import { makeStyles, useTheme } from "../../theme";
import { formatCount, formatLongDate } from "../../utils/format";
import { useCatalogStatusViewModel } from "../catalog/useCatalogStatusViewModel";
import { useHealthViewModel } from "../health/useHealthViewModel";
import { speak } from "../voice/voiceService";
import appConfig from "../../../app.json";

const APP_VERSION = appConfig.expo.version;
const VOICE_SAMPLE = "Hola, soy MediVoz. Así sonarán mis respuestas.";

function catalogSummary(status) {
  if (!status || status.total === 0) {
    return "La lista está vacía.";
  }
  const count = `${formatCount(status.total, "medicina", "medicinas")} del INVIMA.`;
  if (status.source !== "official") {
    return `${count} Es la lista que viene con MediVoz.`;
  }
  return `${count} Lista actualizada${status.updated_at ? ` el ${formatLongDate(status.updated_at)}` : ""}.`;
}

/** Lo que casi nadie cambia: queda fuera de la primera pantalla de Ajustes. */
export function MoreOptions({ onBack }) {
  const settings = useSettings();
  const theme = useTheme();
  const styles = useStyles();
  const catalog = useCatalogStatusViewModel();
  const health = useHealthViewModel();
  const profile = PERFORMANCE_PROFILES.find((option) => option.value === settings.performance);
  const speechRate = SPEECH_RATES.find((option) => option.value === settings.speechRate);
  const alarmWait = ALARM_WAITS.find((option) => option.value === settings.alarmWaitSeconds);
  const connectionText = health.isChecking ? "Verificando la conexión..." : health.isConnected ? "MediVoz está conectado" : "MediVoz no tiene conexión";

  const updateCatalog = async () => {
    const status = await catalog.updateFromOfficialSource();
    if (status) {
      notifySuccess();
      showToast({ message: `Lista actualizada: ${formatCount(status.total, "medicina", "medicinas")}`, tone: "success" });
    }
  };

  const restoreDefaults = () => {
    resetSettings();
    showToast({ message: "Ajustes restablecidos" });
  };

  return (
    <Screen backLabel="Ajustes" hideSettings onBack={onBack} title="Más opciones">
      <View style={styles.list}>
        <Disclosure icon="volume-high-outline" summary={`Velocidad ${speechRate?.label.toLowerCase()}`} title="Voz de MediVoz">
          <View style={styles.group}>
            <Text style={styles.label}>Velocidad de la voz</Text>
            <SegmentedControl accessibilityLabel="Velocidad de la voz" onChange={(value) => updateSetting("speechRate", value)} options={SPEECH_RATES} value={settings.speechRate} />
          </View>
          <Button accessibilityLabel="Probar la voz" icon="volume-high" onPress={() => speak(VOICE_SAMPLE)} title="Probar la voz" variant="secondary" />
          <SwitchRow
            description="Para entenderte mejor, MediVoz envía lo que dices a un servicio de inteligencia artificial (OpenCode). No se guarda tu voz ni lo que dices."
            label="Entender mejor con inteligencia artificial"
            onValueChange={(value) => updateSetting("aiEnabled", value)}
            value={settings.aiEnabled}
          />
        </Disclosure>

        <Disclosure icon="alarm-outline" summary={`Te espera ${alarmWait?.label}`} title="Espera de la alarma">
          <SegmentedControl accessibilityLabel="Tiempo de espera del micrófono" onChange={(value) => updateSetting("alarmWaitSeconds", value)} options={ALARM_WAITS} value={settings.alarmWaitSeconds} />
          <Text style={styles.helper}>Si nadie responde en ese tiempo, el micrófono se apaga solo.</Text>
        </Disclosure>

        <Disclosure icon="phone-portrait-outline" summary={profile?.label} title="Movimiento y vibración">
          <View style={styles.group}>
            <Text style={styles.label}>Animaciones</Text>
            <SegmentedControl accessibilityLabel="Animaciones" onChange={(value) => updateSetting("performance", value)} options={PERFORMANCE_PROFILES} value={settings.performance} />
            <Text style={styles.helper}>{profile?.description}</Text>
            {settings.performance === "fluido" && theme.motionLevel === "reduced" ? (
              <Text style={styles.helper}>Tu celular pide reducir el movimiento, así que MediVoz solo usa transiciones suaves.</Text>
            ) : null}
          </View>
          <SwitchRow description="Vibra al confirmar una toma o guardar." label="Vibración" onValueChange={(value) => updateSetting("hapticsEnabled", value)} value={settings.hapticsEnabled} />
        </Disclosure>

        <Disclosure icon="library-outline" summary={catalog.isLoading ? "Consultando..." : catalogSummary(catalog.status)} title="Lista de medicinas">
          <Text style={styles.body}>{catalog.isLoading ? "Consultando la lista..." : catalogSummary(catalog.status)}</Text>
          <Text style={styles.helper}>Los nombres vienen de la lista oficial del INVIMA. Sirven para reconocer la medicina; no reemplazan la fórmula médica.</Text>
          {catalog.errorMessage ? <Notice>{catalog.errorMessage}</Notice> : null}
          <Button
            accessibilityLabel="Actualizar la lista de medicinas"
            icon="cloud-download-outline"
            loading={catalog.isUpdating}
            onPress={updateCatalog}
            title={catalog.isUpdating ? "Actualizando..." : "Actualizar la lista"}
            variant="secondary"
          />
          {catalog.isUpdating ? <Text style={styles.helper}>La descarga puede tardar cerca de un minuto. Necesita internet.</Text> : null}
        </Disclosure>

        <Disclosure icon="cloud-outline" summary={connectionText} title="Conexión">
          <View style={styles.status}>
            <Ionicons
              color={health.isConnected ? theme.colors.brand : health.isChecking ? theme.colors.inkMuted : theme.colors.alert}
              name={health.isConnected ? "checkmark-circle" : health.isChecking ? "ellipsis-horizontal-circle" : "alert-circle"}
              size={24}
            />
            <Text style={styles.statusText}>{connectionText}</Text>
          </View>
          <Text selectable style={styles.helper}>{`Dirección: ${health.apiUrl}`}</Text>
          {health.errorMessage ? <Notice>{health.errorMessage}</Notice> : null}
          <Button accessibilityLabel="Probar la conexión" disabled={health.isChecking} icon="refresh" onPress={health.checkConnection} title="Probar conexión" variant="secondary" />
        </Disclosure>

        <Disclosure icon="information-circle-outline" summary={`MediVoz ${APP_VERSION}`} title="Acerca de">
          <Text style={styles.body}>{`MediVoz ${APP_VERSION}`}</Text>
          <Text style={styles.helper}>Te ayuda con tus medicinas en casa. Proyecto de grado, Universidad Industrial de Santander.</Text>
          <ConfirmButton accessibilityLabel="Restablecer ajustes" confirmTitle="Confirmar restablecer" icon="refresh-circle-outline" onConfirm={restoreDefaults} title="Restablecer ajustes" />
        </Disclosure>
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  list: { gap: theme.spacing.smd },
  group: { gap: theme.spacing.smd },
  label: theme.type.label,
  helper: theme.type.subhead,
  body: theme.type.body,
  status: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  statusText: { ...theme.type.bodyStrong, flex: 1 }
}));
