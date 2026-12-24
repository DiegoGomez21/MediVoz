import { useState } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { SwitchRow } from "../../components/Controls";
import { PressableScale } from "../../components/PressableScale";
import { Screen, Surface } from "../../components/Screen";
import { tapLight } from "../../feedback/haptics";
import { ROLES, useProfile } from "../../profile/profileStore";
import { TEXT_SIZES, THEMES, updateSetting, useSettings } from "../../settings/settingsStore";
import { makeStyles, palettes, useTheme } from "../../theme";
import { useHardwareBack } from "../../utils/useHardwareBack";
import { DataScreen } from "../profiles/DataScreen";
import { requestAlarmCall } from "../notifications/alarmCall";
import { LockedAlarmTest } from "./LockedAlarmTest";
import { MicrophoneTest } from "./MicrophoneTest";
import { MoreOptions } from "./MoreOptions";
import { VoiceOptions } from "./VoiceOptions";

const ALARM_SAMPLE = { title: "Hora de tu medicina", body: "Esta es una prueba", text: "Esta es una prueba de la alarma. Hora de tu medicina. ¿Ya la tomaste?" };

const SWITCHES = [
  { key: "speechEnabled", label: "MediVoz habla", description: "Lee en voz alta sus respuestas." },
  { key: "alarmCallEnabled", label: "Responder a la alarma hablando", description: "El micrófono se abre cuando suena." }
];

// Se elige viendo, no leyendo: cada opción muestra cómo queda. `renderSample` recibe la opción y si está elegida.
function SamplePicker({ label, options, value, onChange, renderSample }) {
  const styles = useStyles();
  return (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.samples}>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <PressableScale
            accessibilityLabel={option.label}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            contentStyle={[styles.sample, isSelected ? styles.selected : null]}
            key={option.value}
            onPress={() => {
              tapLight();
              onChange(option.value);
            }}
            style={styles.sampleItem}
          >
            {renderSample(option, isSelected)}
            <Text style={[styles.sampleLabel, isSelected ? styles.selectedText : null]}>{option.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// Una pantalla en miniatura con los colores del tema: fondo, tarjeta, momentos del día y botón.
function ThemeSample({ palette }) {
  const styles = useStyles();
  return (
    <View style={[styles.miniScreen, { backgroundColor: palette.canvas, borderColor: palette.control }]}>
      <View style={[styles.miniCard, { backgroundColor: palette.surface }]}>
        <View style={styles.miniMoments}>
          {[palette.morning, palette.afternoon, palette.night].map((color) => <View key={color} style={[styles.miniMoment, { backgroundColor: color }]} />)}
        </View>
        <View style={[styles.miniButton, { backgroundColor: palette.brand }]} />
      </View>
    </View>
  );
}

function LinkRow({ label, value, isLast, onPress }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <PressableScale accessibilityLabel={label} accessibilityRole="button" accessibilityValue={value ? { text: value } : undefined} contentStyle={[styles.row, isLast ? null : styles.separator]} onPress={onPress}>
      <View style={styles.rowText}>
        <Text style={styles.label}>{label}</Text>
        {value ? <Text style={styles.helper}>{value}</Text> : null}
      </View>
      <Ionicons color={theme.colors.inkMuted} name="chevron-forward" size={22} />
    </PressableScale>
  );
}

export function SettingsScreen({ onBack, onChangeProfile }) {
  const settings = useSettings();
  const person = useProfile();
  const styles = useStyles();
  const [Page, setPage] = useState(null);
  const closePage = () => setPage(null);
  const role = ROLES.find((option) => option.value === (person.access ?? person.role));
  useHardwareBack(Boolean(Page), closePage);

  if (Page) {
    return <Page onBack={closePage} />;
  }

  return (
    <Screen backLabel="Hoy" hideSettings onBack={onBack} title="Ajustes">
      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.label}>Tamaño de la letra</Text>
        <SamplePicker
          label="Tamaño de la letra"
          onChange={(value) => updateSetting("textSize", value)}
          options={TEXT_SIZES}
          renderSample={(option, isSelected) => <Text allowFontScaling={false} style={[styles.letter, { fontSize: 28 * option.scale }, isSelected ? styles.selectedText : null]}>A</Text>}
          value={settings.textSize}
        />
      </Surface>

      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.label}>Colores</Text>
        <SamplePicker
          label="Colores"
          onChange={(value) => updateSetting("theme", value)}
          options={THEMES}
          renderSample={(option) => <ThemeSample palette={palettes[option.value][settings.darkBackground ? "dark" : "light"]} />}
          value={settings.theme}
        />
        <SwitchRow description="Cansa menos la vista de noche. Las tarjetas siguen claras." label="Fondo oscuro" onValueChange={(value) => updateSetting("darkBackground", value)} value={settings.darkBackground} />
      </Surface>

      <Surface style={styles.list}>
        <LinkRow label="Voz de MediVoz" onPress={() => setPage(() => VoiceOptions)} value="Voz, tono, velocidad y volumen" />
        {SWITCHES.map((option, index) => (
          <View key={option.key} style={[styles.row, index === SWITCHES.length - 1 ? null : styles.separator]}>
            <View style={styles.rowText}>
              <SwitchRow description={option.description} label={option.label} onValueChange={(value) => updateSetting(option.key, value)} value={settings[option.key]} />
            </View>
          </View>
        ))}
      </Surface>

      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.label}>Micrófono</Text>
        <MicrophoneTest />
      </Surface>

      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.label}>Comprobar la alarma</Text>
        <Button accessibilityLabel="Probar la alarma" icon="alarm-outline" onPress={() => requestAlarmCall(ALARM_SAMPLE)} title="Probar la alarma" variant="secondary" />
        <LockedAlarmTest />
      </Surface>

      <Surface style={styles.list}>
        {role ? <LinkRow label="Quién usa este celular" onPress={onChangeProfile} value={`${role.summary} ${person.name}`} /> : null}
        <LinkRow label="Mis datos y celulares" onPress={() => setPage(() => DataScreen)} value="Conectar otro celular, privacidad y borrar" />
        <LinkRow isLast label="Más opciones" onPress={() => setPage(() => MoreOptions)} />
      </Surface>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  card: { boxShadow: theme.shadows.card, gap: theme.spacing.md },
  list: { boxShadow: theme.shadows.card, gap: 0, paddingVertical: theme.spacing.xs },
  label: theme.type.bodyStrong,
  helper: theme.type.subhead,
  samples: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  sampleItem: { flexBasis: 84, flexGrow: 1 },
  sample: {
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderCurve: "continuous",
    borderRadius: theme.radius.sm,
    borderWidth: 2,
    gap: theme.spacing.xs,
    justifyContent: "flex-end",
    minHeight: 88,
    paddingHorizontal: theme.spacing.xs,
    paddingVertical: theme.spacing.sm
  },
  selected: { backgroundColor: theme.colors.brand, borderColor: theme.colors.brand },
  selectedText: { color: theme.colors.onInk },
  letter: { color: theme.colors.ink, fontFamily: theme.fonts.bold, lineHeight: 46 },
  sampleLabel: { ...theme.type.label, textAlign: "center" },
  miniScreen: { alignSelf: "stretch", borderRadius: 12, borderWidth: 1, padding: 6 },
  miniCard: { borderRadius: 8, gap: 5, padding: 5 },
  miniMoments: { flexDirection: "row", gap: 4 },
  miniMoment: { borderRadius: 4, flex: 1, height: 16 },
  miniButton: { borderRadius: 5, height: 10 },
  row: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm, minHeight: 64, paddingVertical: theme.spacing.smd },
  rowText: { flex: 1, gap: 2 },
  separator: { borderBottomColor: theme.colors.separator, borderBottomWidth: theme.isHighContrast ? 2 : 1 }
}));
