import { useState } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button, ConfirmButton } from "../../components/Button";
import { Stepper } from "../../components/Controls";
import { PillArt } from "../../components/PillArt";
import { Notice, Screen, Surface } from "../../components/Screen";
import { makeStyles, useTheme } from "../../theme";
import { ALL_DAYS, formatDays, formatTime, formatUnits, kindOf, leftText, unitOf } from "../../utils/format";
import { MOMENTS, momentOf, momentPalette } from "../../utils/moments";
import { describeSchedule } from "./schedule";

const BLISTER = 10;
const REFILL = 30;

/** "Alcanza para 4 días": lo mismo en la lista y en el detalle. */
export function supplyText(medication) {
  const days = medication.days_of_supply;
  if (medication.stock_quantity <= 0 || days === null || days === undefined) {
    return leftText(medication.stock_quantity, unitOf(medication));
  }
  return days === 0 ? "No alcanza para hoy" : `Alcanza para ${days === 1 ? "1 día" : `${days} días`}`;
}

function Slot({ moment, times }) {
  const theme = useTheme();
  const styles = useStyles();
  const palette = momentPalette(moment.key, theme.colors);
  const isUsed = times.length > 0;
  const color = { color: isUsed ? palette.foreground : theme.colors.inkMuted };

  return (
    <View accessible style={[styles.slot, theme.surfaceBorder, { backgroundColor: isUsed ? palette.background : theme.colors.surfaceMuted }]}>
      <Ionicons color={color.color} name={moment.icon} size={24} />
      <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.slotLabel, color]}>{moment.label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={Math.max(1, times.length)} style={[styles.slotTime, color]}>{isUsed ? times.map((reminder) => formatTime(reminder.time_of_day)).join("\n") : "No"}</Text>
    </View>
  );
}

// Tira de diez pastillas: llenas las que quedan, hasta diez.
function Blister({ quantity, isLow }) {
  const theme = useTheme();
  const styles = useStyles();
  const left = Math.min(BLISTER, Math.ceil(quantity));

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.blister}>
      {Array.from({ length: BLISTER }, (_, index) => (
        <View key={index} style={[styles.bubble, index < left ? { backgroundColor: isLow ? theme.colors.alert : theme.colors.brand } : null]} />
      ))}
    </View>
  );
}

function whenText(medication, first, unit) {
  if (medication.schedule) {
    return describeSchedule(medication.schedule, unit);
  }
  return first ? `${formatDays(first.days_of_week ?? ALL_DAYS)}, ${formatUnits(first.dose_quantity ?? 1, unit)}` : "Sin horario fijo";
}

function stockText(medication, isLow) {
  const supply = medication.stock_quantity > 0 && typeof medication.days_of_supply === "number" ? `${supplyText(medication)}. ` : "";
  return `${supply}${isLow ? "Es hora de comprar más." : `Te avisamos cuando queden ${medication.critical_stock_quantity}.`}`;
}

export function MedicationDetail({ medication, times, isSaving, errorMessage, backLabel, onBack, onEdit, onRemove, onRestock, onPause }) {
  const styles = useStyles();
  const [isRestocking, setIsRestocking] = useState(false);
  const [amount, setAmount] = useState(REFILL);
  const unit = unitOf(medication);
  const active = times.filter((reminder) => reminder.is_active);
  const isPaused = times.length > 0 && active.length === 0;
  const isLow = Boolean(medication.is_stock_low);
  const instructions = medication.schedule?.instructions ?? times[0]?.instructions;
  const showsIngredient = medication.active_ingredient && !medication.active_ingredient.toLowerCase().includes(medication.name.toLowerCase());
  const source = [showsIngredient ? `Contiene ${medication.active_ingredient.toLowerCase()}.` : null, medication.catalog_cum ? "Datos de la lista del INVIMA." : null].filter(Boolean).join(" ");

  const restock = async () => {
    if (await onRestock(amount)) {
      setIsRestocking(false);
      setAmount(REFILL);
    }
  };

  return (
    <Screen aside={<PillArt size={76} unit={kindOf(medication)} />} backLabel={backLabel} description={medication.dose_label} hideSettings onBack={onBack} title={medication.name}>
      {errorMessage ? <Notice>{errorMessage}</Notice> : null}

      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Cuándo la tomas</Text>
        {isPaused ? <Notice tone="info">En pausa: MediVoz no te avisa estas tomas.</Notice> : null}
        {times.length > 0 ? (
          <View style={styles.slots}>
            {MOMENTS.map((moment) => (
              <Slot key={moment.key} moment={moment} times={(isPaused ? times : active).filter((reminder) => momentOf(reminder.time_of_day) === moment.key)} />
            ))}
          </View>
        ) : null}
        <Text style={styles.text}>{whenText(medication, times[0], unit)}</Text>
        {instructions ? <Text style={styles.text}>{instructions}</Text> : null}
      </Surface>

      <Surface style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{leftText(medication.stock_quantity, unit)}</Text>
        <Blister isLow={isLow} quantity={medication.stock_quantity} />
        <Text style={[styles.text, isLow ? styles.low : null]}>{stockText(medication, isLow)}</Text>
        {isRestocking ? (
          <View style={styles.restock}>
            <Stepper formatValue={(value) => formatUnits(value, unit)} label="¿Cuántas compraste?" max={500} onChange={setAmount} value={amount} />
            <Button accessibilityLabel="Guardar la compra" icon="checkmark" loading={isSaving} onPress={restock} size="lg" title={`Sumar ${formatUnits(amount, unit)}`} />
            <Button accessibilityLabel="Cancelar la compra" onPress={() => setIsRestocking(false)} title="Cancelar" variant="secondary" />
          </View>
        ) : (
          <Button accessibilityLabel="Ya compré más" icon="bag-add-outline" onPress={() => setIsRestocking(true)} title="Ya compré más" variant={isLow ? "primary" : "secondary"} />
        )}
      </Surface>

      {source ? <Text style={styles.source}>{source}</Text> : null}

      <View style={styles.actions}>
        <Button accessibilityLabel={`Cambiar ${medication.name}`} icon="create-outline" onPress={onEdit} style={styles.action} title="Cambiar" variant="inverse" />
        {times.length > 0 ? (
          <Button
            accessibilityLabel={isPaused ? "Reanudar los avisos" : "Pausar los avisos"}
            disabled={isSaving}
            icon={isPaused ? "play" : "pause"}
            onPress={() => onPause(!isPaused)}
            style={styles.action}
            title={isPaused ? "Reanudar" : "Pausar"}
            variant="inverse"
          />
        ) : null}
        <ConfirmButton accessibilityLabel={`Eliminar ${medication.name}`} confirmTitle="Sí, eliminar" disabled={isSaving} icon="trash-outline" onConfirm={onRemove} style={styles.action} title="Eliminar" />
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  card: { boxShadow: theme.shadows.card, gap: theme.spacing.md, padding: theme.spacing.mdl },
  heading: theme.type.title,
  text: theme.type.body,
  low: { color: theme.colors.alert, fontFamily: theme.fonts.bold },
  source: { ...theme.type.subhead, color: theme.colors.onCanvasMuted },
  slots: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  slot: { alignItems: "center", borderCurve: "continuous", borderRadius: theme.radius.sm, flexBasis: theme.font(76), flexGrow: 1, gap: theme.spacing.xs, paddingHorizontal: theme.spacing.xs, paddingVertical: theme.spacing.smd },
  slotLabel: { ...theme.type.label, textAlign: "center" },
  slotTime: { ...theme.type.subhead, textAlign: "center" },
  blister: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  bubble: { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.separator, borderRadius: theme.radius.full, borderWidth: 1, flexBasis: "16%", flexGrow: 1, height: 26 },
  restock: { gap: theme.spacing.md },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  action: { flexBasis: 140, flexGrow: 1 }
}));
