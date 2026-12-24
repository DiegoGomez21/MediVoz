import { Image, Linking, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { Screen, Surface } from "../../components/Screen";
import { CONSENT_VERSION, updateSetting } from "../../settings/settingsStore";
import { makeStyles, useTheme } from "../../theme";
import { PRIVACY_URL } from "../profiles/profilesService";

const POINTS = [
  { icon: "medkit-outline", title: "Datos de salud", text: "MediVoz guarda las medicinas, las tomas, los síntomas y los datos médicos que escribas. Los ven los celulares que tú conectes y quienes administran el servidor. Puedes borrarlos cuando quieras. También queda una copia de las medicinas y las tomas en este celular, para usarlas sin internet; puedes apagarla en Ajustes." },
  { icon: "mic-outline", title: "Tu voz", text: "Para entenderte, MediVoz envía lo que dices, tus medicinas y tus síntomas a un servicio de inteligencia artificial (OpenCode) que puede estar fuera de Colombia. También las órdenes médicas que elijas. MediVoz no guarda la grabación." },
  { icon: "alert-circle-outline", title: "No reemplaza a tu médico", text: "En una emergencia, llama al 123." }
];

function accept(aiEnabled) {
  updateSetting("aiEnabled", aiEnabled);
  updateSetting("acceptedConsent", CONSENT_VERSION);
}

/** Lo primero que se ve: nada se guarda ni se envía antes de aceptar. */
export function ConsentScreen() {
  const theme = useTheme();
  const styles = useStyles();

  return (
    <Screen hideSettings>
      <View style={styles.brand}>
        <Image accessibilityIgnoresInvertColors alt="" source={require("../../../assets/logo.png")} style={styles.logo} />
        <Text accessibilityRole="header" style={styles.title}>Antes de empezar</Text>
      </View>
      <Surface style={styles.points}>
        {POINTS.map((point) => (
          <View key={point.title} style={styles.point}>
            <Ionicons color={theme.colors.brand} name={point.icon} size={26} />
            <View style={styles.flex}>
              <Text style={styles.label}>{point.title}</Text>
              <Text style={styles.text}>{point.text}</Text>
            </View>
          </View>
        ))}
      </Surface>
      <Text style={styles.note}>Si cuidas a otra persona, cuéntale y pídele permiso antes de anotar sus datos.</Text>
      <Button accessibilityLabel="Acepto" onPress={() => accept(true)} size="lg" title="Acepto" />
      <Button accessibilityLabel="Acepto, sin enviar mi voz" onPress={() => accept(false)} title="Acepto, sin enviar mi voz" variant="inverse" />
      <Button accessibilityLabel="Leer la política de privacidad" icon="document-text-outline" onPress={() => Linking.openURL(PRIVACY_URL)} title="Leer la política de privacidad" variant="inverse" />
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, gap: 2 },
  brand: { alignItems: "center", flexDirection: "row", gap: theme.spacing.smd },
  logo: { borderRadius: 16, height: 56, width: 56 },
  title: { ...theme.type.display, color: theme.colors.onCanvas, flex: 1 },
  points: { gap: theme.spacing.mdl },
  point: { flexDirection: "row", gap: theme.spacing.smd },
  label: theme.type.bodyStrong,
  text: theme.type.body,
  note: { ...theme.type.subhead, color: theme.colors.onCanvasMuted }
}));
