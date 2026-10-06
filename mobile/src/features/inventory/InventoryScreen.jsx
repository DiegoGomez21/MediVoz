import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";

import { colors } from "../../theme/colors";
import { spacing } from "../../theme/spacing";
import { useMedicationsViewModel } from "../medications/useMedicationsViewModel";

export function InventoryScreen() {
  const { medications, isLoading, errorMessage } = useMedicationsViewModel();
  const lowStockCount = medications.filter((medication) => medication.is_stock_low).length;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.kicker}>MediVoz</Text>
        <Text style={styles.title}>Inventario</Text>
        <Text style={styles.description}>Consulta las existencias y identifica medicamentos próximos a agotarse.</Text>
        {lowStockCount > 0 ? <View style={styles.alert}><Text style={styles.alertText}>{`${lowStockCount} ${lowStockCount === 1 ? "medicamento" : "medicamentos"} con stock bajo`}</Text></View> : null}
        {isLoading ? <ActivityIndicator color={colors.primary} /> : null}
        {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
        {medications.map((medication) => (
          <View key={medication.id} style={[styles.card, medication.is_stock_low ? styles.lowCard : null]}>
            <Text style={styles.name}>{medication.name}</Text>
            <Text style={styles.dose}>{medication.dose_label}</Text>
            <Text style={styles.quantity}>{`${medication.stock_quantity} unidades disponibles`}</Text>
            <Text style={styles.threshold}>{`Nivel crítico: ${medication.critical_stock_quantity} unidades`}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background }, container: { gap: spacing.md, padding: spacing.xl }, kicker: { color: colors.primary, fontSize: 18, fontWeight: "700" }, title: { color: colors.text, fontSize: 34, fontWeight: "800" }, description: { color: colors.mutedText, fontSize: 18, lineHeight: 26 }, alert: { backgroundColor: colors.warningBackground, borderRadius: 14, padding: spacing.md }, alertText: { color: colors.warning, fontSize: 17, fontWeight: "800" }, card: { backgroundColor: colors.onPrimary, borderColor: colors.primary, borderRadius: 16, borderWidth: 1, gap: 4, padding: spacing.lg }, lowCard: { borderColor: colors.warning, backgroundColor: colors.warningBackground }, name: { color: colors.text, fontSize: 21, fontWeight: "800" }, dose: { color: colors.mutedText, fontSize: 16 }, quantity: { color: colors.primary, fontSize: 19, fontWeight: "800", marginTop: spacing.sm }, threshold: { color: colors.mutedText, fontSize: 15 }, error: { color: colors.danger, fontWeight: "700" }
});
