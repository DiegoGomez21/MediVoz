import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "../../components/Button";
import { Badge, ProgressBar, Stepper } from "../../components/Controls";
import { Notice, Screen, Surface } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { makeStyles, useTheme } from "../../theme";
import { formatUnits } from "../../utils/format";
import { useMedicationsViewModel } from "../medications/useMedicationsViewModel";

const DEFAULT_RESTOCK = 30;

function stockRatio(medication) {
  // La barra compara las existencias con el doble del nivel crítico, que se toma como "lleno".
  const reference = Math.max(medication.critical_stock_quantity * 2, medication.stock_quantity, 1);
  return medication.stock_quantity / reference;
}

function supplyText(medication) {
  if (medication.days_of_supply === null || medication.days_of_supply === undefined) {
    return null;
  }
  if (medication.days_of_supply === 0) {
    return "No alcanza para las tomas de hoy.";
  }
  return medication.days_of_supply === 1 ? "Alcanza para 1 día." : `Alcanza para unos ${medication.days_of_supply} días.`;
}

function InventoryCard({ medication, isSaving, onRestock }) {
  const styles = useStyles();
  const [isRestocking, setIsRestocking] = useState(false);
  const [units, setUnits] = useState(DEFAULT_RESTOCK);
  const isLow = Boolean(medication.is_stock_low);
  const supply = supplyText(medication);

  const confirmRestock = async () => {
    if (await onRestock(medication, units)) {
      setIsRestocking(false);
      setUnits(DEFAULT_RESTOCK);
    }
  };

  return (
    <Surface style={[styles.card, isLow ? styles.lowCard : null]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardText}>
          <Text style={styles.name}>{medication.name}</Text>
          <Text style={styles.details}>{medication.dose_label}</Text>
        </View>
        {isLow ? <Badge icon="alert-circle" tone="danger">Por agotarse</Badge> : null}
      </View>
      <ProgressBar accessibilityLabel={`Existencias de ${medication.name}`} tone={isLow ? "danger" : "success"} value={stockRatio(medication)} />
      <Text style={[styles.quantity, isLow ? styles.quantityLow : null]}>
        {medication.stock_quantity === 1 ? "1 unidad disponible" : `${medication.stock_quantity} unidades disponibles`}
      </Text>
      <Text style={styles.details}>{`Nivel crítico: ${formatUnits(medication.critical_stock_quantity)}`}</Text>
      {supply ? <Text style={styles.details}>{supply}</Text> : null}

      {isRestocking ? (
        <View style={styles.restock}>
          <Stepper formatValue={formatUnits} label="Unidades que recibiste" max={990} min={1} onChange={setUnits} step={units < 10 ? 1 : 10} value={units} />
          <View style={styles.actions}>
            <Button accessibilityLabel={`Agregar ${formatUnits(units)} a ${medication.name}`} loading={isSaving} onPress={confirmRestock} style={styles.primaryAction} title={`Agregar ${formatUnits(units)}`} />
            <Button accessibilityLabel="Cancelar" onPress={() => setIsRestocking(false)} style={styles.action} title="Cancelar" variant="secondary" />
          </View>
        </View>
      ) : (
        <Button accessibilityLabel={`Reabastecer ${medication.name}`} icon="add-circle-outline" onPress={() => setIsRestocking(true)} title="Reabastecer" variant={isLow ? "primary" : "secondary"} />
      )}
    </Surface>
  );
}

export function InventoryScreen() {
  const viewModel = useMedicationsViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const { medications, isLoading, errorMessage } = viewModel;
  const lowStockCount = medications.filter((medication) => medication.is_stock_low).length;
  // Lo que se está agotando va primero.
  const sortedMedications = [...medications].sort((first, second) => Number(Boolean(second.is_stock_low)) - Number(Boolean(first.is_stock_low)));

  const restock = async (medication, units) => {
    try {
      await viewModel.updateMedication(medication.id, { stock_quantity: medication.stock_quantity + units });
      notifySuccess();
      showToast({ message: `Se agregaron ${formatUnits(units)} a ${medication.name}`, tone: "success" });
      return true;
    } catch {
      // El ViewModel conserva el mensaje producido por la API.
      return false;
    }
  };

  return (
    <Screen description="Consulta las existencias e identifica los medicamentos próximos a agotarse." title="Inventario">
      {lowStockCount > 0 ? (
        <View accessibilityRole="alert" style={styles.alert}>
          <Ionicons color={theme.colors.onInk} name="alert-circle" size={26} />
          <Text style={styles.alertText}>{`${lowStockCount} ${lowStockCount === 1 ? "medicamento" : "medicamentos"} con stock bajo`}</Text>
        </View>
      ) : null}
      {isLoading ? <ActivityIndicator color={theme.colors.ink} /> : null}
      {errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadMedications}>{errorMessage}</Notice> : null}
      {viewModel.hasLoaded && medications.length === 0 ? <Text style={styles.details}>Registra un medicamento para llevar su inventario.</Text> : null}
      <View style={styles.list}>
        {sortedMedications.map((medication) => <InventoryCard isSaving={viewModel.isSaving} key={medication.id} medication={medication} onRestock={restock} />)}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  alert: {
    alignItems: "center",
    backgroundColor: theme.colors.coral,
    borderCurve: "continuous",
    borderRadius: theme.radius.md,
    flexDirection: "row",
    gap: theme.spacing.smd,
    padding: theme.spacing.md
  },
  alertText: { ...theme.type.bodyStrong, color: theme.colors.onInk, flex: 1 },
  list: { gap: theme.spacing.smd },
  card: { padding: theme.spacing.mdl },
  lowCard: { backgroundColor: theme.colors.coralSoft },
  cardHeader: { alignItems: "flex-start", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  cardText: { flex: 1, gap: 2, minWidth: 140 },
  name: theme.type.headline,
  details: theme.type.subhead,
  quantity: { ...theme.type.bodyStrong, color: theme.colors.teal },
  quantityLow: { color: theme.colors.coral },
  restock: { gap: theme.spacing.md },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  primaryAction: { flexBasis: 180, flexGrow: 2 },
  action: { flexBasis: 96, flexGrow: 1 }
}));
