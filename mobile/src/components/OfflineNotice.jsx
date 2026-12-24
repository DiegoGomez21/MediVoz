import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useOffline } from "../api/offline";
import { makeStyles, useTheme } from "../theme";
import { formatClock, formatLongDate } from "../utils/format";

function savedText(savedAt) {
  const date = new Date(savedAt);
  return date.toDateString() === new Date().toDateString() ? `a las ${formatClock(date)}` : `el ${formatLongDate(date.toISOString())}`;
}

/** Avisa que lo que se ve es una copia y cuántas tomas faltan por enviar. Con conexión y todo enviado no aparece. */
export function OfflineNotice() {
  const theme = useTheme();
  const styles = useStyles();
  const { savedAt, pending } = useOffline();
  if (!savedAt && pending === 0) {
    return null;
  }
  const lines = [
    savedAt ? `Sin internet. Ves lo que se guardó ${savedText(savedAt)}.`.replace("..", ".") // "p. m." ya trae su punto.
      : null,
    pending > 0 ? `${pending === 1 ? "Falta enviar 1 registro" : `Falta enviar ${pending} registros`}. MediVoz lo hará solo al volver el internet.` : null
  ];

  return (
    <View accessibilityLiveRegion="polite" accessible style={styles.box}>
      <Ionicons color={theme.colors.brand} name="cloud-offline-outline" size={24} />
      <Text style={styles.text}>{lines.filter(Boolean).join(" ")}</Text>
    </View>
  );
}

const useStyles = makeStyles((theme) => ({
  box: { alignItems: "center", backgroundColor: theme.colors.brandSoft, borderCurve: "continuous", borderRadius: theme.radius.sm, flexDirection: "row", gap: theme.spacing.smd, minHeight: 52, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.smd },
  text: { ...theme.type.bodyStrong, color: theme.colors.brand, flex: 1 }
}));
