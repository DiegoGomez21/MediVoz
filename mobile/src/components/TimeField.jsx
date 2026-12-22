import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { tapLight } from "../feedback/haptics";
import { makeStyles, useTheme } from "../theme";
import { formatTime } from "../utils/format";
import { PressableScale } from "./PressableScale";

const DAY_MINUTES = 1440;
const MINUTE_STEP = 5;

function shift(time, minutes) {
  const [hours, current] = time.split(":").map(Number);
  let total = hours * 60 + current;
  if (minutes === 60 || minutes === -60) {
    total += minutes;
  } else {
    // Desde una hora como 8:07 el primer toque llega al múltiplo de 5 más cercano en esa dirección.
    total = minutes > 0 ? (Math.floor(total / MINUTE_STEP) + 1) * MINUTE_STEP : (Math.ceil(total / MINUTE_STEP) - 1) * MINUTE_STEP;
  }
  total = (total + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Hora con botones, sin teclado: no hay forma de escribir una hora que no existe. `value` va en 24 horas ("20:30"). */
export function TimeField({ label, value, onChange }) {
  const theme = useTheme();
  const styles = useStyles();
  const move = (minutes) => () => {
    tapLight();
    onChange(shift(value, minutes));
  };
  const about = label.toLowerCase();

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <PressableScale accessibilityLabel={`Una hora antes, ${about}`} accessibilityRole="button" contentStyle={styles.hour} onPress={move(-60)}>
          <Ionicons color={theme.colors.ink} name="remove" size={26} />
        </PressableScale>
        <Text accessibilityLiveRegion="polite" style={styles.time}>{formatTime(value)}</Text>
        <PressableScale accessibilityLabel={`Una hora después, ${about}`} accessibilityRole="button" contentStyle={styles.hour} onPress={move(60)}>
          <Ionicons color={theme.colors.ink} name="add" size={26} />
        </PressableScale>
      </View>
      <View style={styles.row}>
        <PressableScale accessibilityLabel={`Cinco minutos antes, ${about}`} accessibilityRole="button" contentStyle={styles.minutes} onPress={move(-MINUTE_STEP)} style={styles.minutesItem}>
          <Text style={styles.minutesText}>− 5 minutos</Text>
        </PressableScale>
        <PressableScale accessibilityLabel={`Cinco minutos después, ${about}`} accessibilityRole="button" contentStyle={styles.minutes} onPress={move(MINUTE_STEP)} style={styles.minutesItem}>
          <Text style={styles.minutesText}>+ 5 minutos</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const useStyles = makeStyles((theme) => {
  const button = {
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.isHighContrast ? theme.colors.ink : "transparent",
    borderWidth: 2,
    justifyContent: "center"
  };
  return {
    field: { gap: theme.spacing.sm },
    label: theme.type.label,
    row: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
    hour: { ...button, borderRadius: theme.radius.full, height: 56, width: 56 },
    time: { ...theme.type.title, flex: 1, fontSize: theme.font(24), lineHeight: theme.font(30), textAlign: "center" },
    minutesItem: { flex: 1 },
    minutes: { ...button, borderRadius: theme.radius.sm, minHeight: 48 },
    minutesText: theme.type.label
  };
});
