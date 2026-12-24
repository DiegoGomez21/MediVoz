import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Button } from "../../components/Button";
import { SegmentedControl, SwitchRow } from "../../components/Controls";
import { Screen, Surface } from "../../components/Screen";
import { LISTEN_PAUSES, SPEECH_PITCHES, SPEECH_RATES, SPEECH_VOLUMES, updateSetting, useSettings } from "../../settings/settingsStore";
import { makeStyles } from "../../theme";
import { listSpanishVoices, speak, stopSpeaking } from "../voice/voiceService";

const VOICE_SAMPLE = "Hola, soy MediVoz. Es hora de tu losartán.";
const RECOMMENDED = { value: null, label: "La recomendada" };

const SOUND_OPTIONS = [
  { key: "speechPitch", label: "Tono", options: SPEECH_PITCHES },
  { key: "speechRate", label: "Velocidad", options: SPEECH_RATES },
  { key: "speechVolume", label: "Volumen", options: SPEECH_VOLUMES, helper: "Si aún suena bajito, sube también el volumen del celular." }
];

// Se elige oyendo: cada cambio suena enseguida.
function change(key, value) {
  updateSetting(key, value);
  speak(VOICE_SAMPLE);
}

export function VoiceOptions({ onBack }) {
  const settings = useSettings();
  const styles = useStyles();
  const [voices, setVoices] = useState(null);
  const regions = [...new Set((voices ?? []).map((voice) => voice.region))];
  const isInstalled = voices?.some((voice) => voice.value === settings.speechVoice);
  const selected = isInstalled ? settings.speechVoice : null;

  useEffect(() => {
    let isMounted = true;
    listSpanishVoices().then((found) => isMounted && setVoices(found));
    return () => {
      isMounted = false;
      stopSpeaking();
    };
  }, []);

  return (
    <Screen backLabel="Ajustes" description="Toca una opción para oír cómo suena." hideSettings onBack={onBack} title="Voz de MediVoz">
      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Quién te habla</Text>
        <SegmentedControl accessibilityLabel="Voz recomendada" onChange={() => change("speechVoice", null)} options={[RECOMMENDED]} value={selected} />
        {regions.map((region) => (
          <View key={region} style={styles.group}>
            <Text style={styles.label}>{region}</Text>
            <SegmentedControl accessibilityLabel={`Voces de ${region}`} onChange={(value) => change("speechVoice", value)} options={voices.filter((voice) => voice.region === region)} value={selected} />
          </View>
        ))}
        {voices?.length === 0 ? (
          <Text style={styles.helper}>Este celular no tiene voces en español para elegir. Se instalan en los ajustes del celular, en «Salida de texto a voz».</Text>
        ) : null}
      </Surface>

      <Surface style={styles.card}>
        {SOUND_OPTIONS.map((option) => (
          <View key={option.key} style={styles.group}>
            <Text style={styles.label}>{option.label}</Text>
            <SegmentedControl accessibilityLabel={`${option.label} de la voz`} onChange={(value) => change(option.key, value)} options={option.options.map((item) => ({ ...item, accessibilityLabel: `${option.label}: ${item.label}` }))} value={settings[option.key]} />
            {option.helper ? <Text style={styles.helper}>{option.helper}</Text> : null}
          </View>
        ))}
        <Button accessibilityLabel="Oír la voz" icon="volume-high" onPress={() => speak(VOICE_SAMPLE)} title="Oír otra vez" variant="secondary" />
      </Surface>

      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>Cuánto espero cuando te callas</Text>
        <SegmentedControl accessibilityLabel="Cuánto espera MediVoz" onChange={(value) => updateSetting("listenPause", value)} options={LISTEN_PAUSES} value={settings.listenPause} />
        <Text style={styles.helper}>Si te corto antes de terminar, elige «Mucho». Si respondo tarde, elige «Poco».</Text>
      </Surface>

      <Surface>
        <SwitchRow
          description="Para entenderte, MediVoz envía lo que dices, y las órdenes médicas que elijas, a un servicio de inteligencia artificial (OpenCode). No se guarda tu voz, lo que dices ni la foto."
          label="Hablar con MediVoz"
          onValueChange={(value) => updateSetting("aiEnabled", value)}
          value={settings.aiEnabled}
        />
      </Surface>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  card: { boxShadow: theme.shadows.card, gap: theme.spacing.md },
  group: { gap: theme.spacing.sm },
  title: theme.type.bodyStrong,
  label: theme.type.label,
  helper: theme.type.subhead
}));
