import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { Button } from "../../components/Button";
import { PillArt } from "../../components/PillArt";
import { OfflineNotice } from "../../components/OfflineNotice";
import { PressableScale } from "../../components/PressableScale";
import { Notice, Screen, Surface } from "../../components/Screen";
import { notifySuccess } from "../../feedback/haptics";
import { showToast } from "../../feedback/toastStore";
import { otherPersonOf, useProfile } from "../../profile/profileStore";
import { makeStyles, useTheme } from "../../theme";
import { kindOf } from "../../utils/format";
import { MOMENTS, momentOf, momentPalette } from "../../utils/moments";
import { useHardwareBack } from "../../utils/useHardwareBack";
import { OrderScreen } from "../orders/OrderScreen";
import { MedicationDetail, supplyText } from "./MedicationDetail";
import { MedicationForm } from "./MedicationForm";
import { timesOf, useMedicationsViewModel } from "./useMedicationsViewModel";

const NEW = "new";
const ORDER = "order";

function MedicationRow({ medication, times, isFirst, onPress }) {
  const theme = useTheme();
  const styles = useStyles();
  const active = times.filter((reminder) => reminder.is_active);
  const moments = MOMENTS.filter((moment) => active.some((reminder) => momentOf(reminder.time_of_day) === moment.key));
  const noMoments = times.length > 0 ? "En pausa" : "Sin horario fijo";
  const when = moments.map((moment) => moment.label).join(", ") || noMoments;

  return (
    <PressableScale
      accessibilityLabel={`Ver ${medication.name}`}
      accessibilityRole="button"
      accessibilityValue={{ text: `${medication.dose_label}. ${when}. ${supplyText(medication)}` }}
      contentStyle={[styles.row, isFirst ? null : styles.rowSeparator]}
      onPress={onPress}
    >
      <View style={styles.pill}><PillArt size={48} unit={kindOf(medication)} /></View>
      <View style={styles.rowText}>
        <Text style={styles.name}>{medication.name}</Text>
        <Text style={styles.details}>{medication.dose_label}</Text>
        <View style={styles.chips}>
          {moments.map((moment) => {
            const palette = momentPalette(moment.key, theme.colors);
            return (
              <View key={moment.key} style={[styles.chip, { backgroundColor: palette.background }]}>
                <Ionicons color={palette.foreground} name={moment.icon} size={16} />
                <Text style={[styles.chipText, { color: palette.foreground }]}>{moment.label}</Text>
              </View>
            );
          })}
          {moments.length === 0 ? <View style={styles.chip}><Text style={styles.chipText}>{noMoments}</Text></View> : null}
        </View>
        <Text style={[styles.details, medication.is_stock_low ? styles.low : null]}>{supplyText(medication)}</Text>
      </View>
      <Ionicons color={theme.colors.inkMuted} name="chevron-forward" size={24} />
    </PressableScale>
  );
}

/**
 * Lista, detalle y formulario de las medicinas. `initialView` abre directo una medicina (su id) o "new";
 * en ese caso "atrás" vuelve con `onExit` a la pantalla de donde venía la persona.
 */
export function MedicationsScreen({ initialView = null, onExit, onVoice }) {
  const viewModel = useMedicationsViewModel();
  const theme = useTheme();
  const styles = useStyles();
  const other = otherPersonOf(useProfile());
  // null es la lista, "new" es agregar, "order" es leer una orden y un número es el detalle de esa medicina.
  const [view, setView] = useState(initialView);
  const [isEditing, setIsEditing] = useState(false);
  const listTitle = other ? `Medicinas de ${other}` : "Tus medicinas";
  const cameFromHome = view !== null && view === initialView && Boolean(onExit);
  const backLabel = cameFromHome ? "Hoy" : listTitle;
  const medication = viewModel.medications.find((current) => current.id === view);
  const times = medication ? timesOf(medication, viewModel.reminders) : [];

  const goBack = () => {
    if (isEditing) {
      setIsEditing(false);
    } else if (cameFromHome) {
      onExit();
    } else {
      setView(null);
    }
  };

  // El botón "atrás" de Android sale primero del formulario o del detalle; la orden médica maneja el suyo.
  useHardwareBack(view !== null && view !== ORDER, goBack);

  // Devuelve true si se guardó; cuando algo falla el ViewModel deja el mensaje en pantalla.
  const attempt = async (action, message, tone = "success") => {
    try {
      await action();
      notifySuccess();
      showToast({ message, tone });
      return true;
    } catch {
      return false;
    }
  };

  const save = async (values) => {
    if (medication) {
      if (await attempt(() => viewModel.updateMedication(medication.id, values), "Cambios guardados")) {
        setIsEditing(false);
      }
    } else if (await attempt(() => viewModel.saveMedication(values), `${values.name} quedó guardada`)) {
      goBack();
    }
  };

  const remove = async () => {
    if (await attempt(() => viewModel.removeMedication(medication.id), `${medication.name} se eliminó`, undefined)) {
      goBack();
    }
  };

  if (view === ORDER) {
    return <OrderScreen backLabel={backLabel} errorMessage={viewModel.errorMessage} isSaving={viewModel.isSaving} onExit={goBack} onSave={viewModel.saveMedication} />;
  }

  if (view === NEW || (medication && isEditing)) {
    return (
      <MedicationForm
        backLabel={backLabel}
        errorMessage={viewModel.errorMessage}
        isSaving={viewModel.isSaving}
        medication={medication}
        onBack={goBack}
        onSave={save}
        onVoice={onVoice}
        times={times}
      />
    );
  }

  if (medication) {
    return (
      <MedicationDetail
        backLabel={backLabel}
        errorMessage={viewModel.errorMessage}
        isSaving={viewModel.isSaving}
        medication={medication}
        onBack={goBack}
        onEdit={() => setIsEditing(true)}
        onPause={(paused) => attempt(() => viewModel.setPaused(medication, paused), paused ? "Avisos en pausa" : "Avisos encendidos")}
        onRemove={remove}
        onRestock={(amount) => attempt(() => viewModel.updateMedication(medication.id, { stock_quantity: medication.stock_quantity + amount }), "Compra guardada")}
        times={times}
      />
    );
  }

  const hasMedications = viewModel.medications.length > 0;
  return (
    <Screen aside={hasMedications ? <Button accessibilityLabel="Agregar una medicina" icon="add" onPress={() => setView(NEW)} title="Agregar" /> : null} hideSettings title={listTitle}>
      {viewModel.errorMessage ? <Notice onRetry={viewModel.hasLoaded ? null : viewModel.loadMedications}>{viewModel.errorMessage}</Notice> : null}
      <OfflineNotice />
      {viewModel.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={theme.colors.canvasAccent} />
          <Text style={[styles.details, styles.onCanvas]}>Cargando las medicinas...</Text>
        </View>
      ) : null}
      {hasMedications ? (
        <Surface style={styles.list}>
          {viewModel.medications.map((current, index) => (
            <MedicationRow isFirst={index === 0} key={current.id} medication={current} onPress={() => setView(current.id)} times={timesOf(current, viewModel.reminders)} />
          ))}
        </Surface>
      ) : null}
      {hasMedications ? <Button accessibilityLabel="Leer una orden médica" icon="document-text-outline" onPress={() => setView(ORDER)} title="Leer una orden médica" variant="inverse" /> : null}
      {viewModel.hasLoaded && !hasMedications ? (
        <Surface style={styles.empty}>
          <PillArt size={72} />
          <Text style={styles.emptyText}>Aún no hay medicinas. Si tienes la orden del médico, tómale una foto y MediVoz las escribe por ti.</Text>
          <Button accessibilityLabel="Leer una orden médica" icon="camera-outline" onPress={() => setView(ORDER)} size="lg" title="Leer una orden médica" />
          <Button accessibilityLabel="Agregar una medicina" icon="add" onPress={() => setView(NEW)} title="Agregar a mano" variant="secondary" />
        </Surface>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((theme) => ({
  loading: { alignItems: "center", flexDirection: "row", gap: theme.spacing.sm },
  onCanvas: { color: theme.colors.onCanvasMuted },
  list: { boxShadow: theme.shadows.card, gap: 0, paddingVertical: theme.spacing.xs },
  row: { alignItems: "center", flexDirection: "row", gap: theme.spacing.smd, paddingVertical: theme.spacing.md },
  rowSeparator: { borderTopColor: theme.colors.separator, borderTopWidth: theme.isHighContrast ? 2 : 1 },
  pill: { alignItems: "center", backgroundColor: theme.colors.brandSoft, borderCurve: "continuous", borderRadius: theme.radius.sm, height: 64, justifyContent: "center", width: 64 },
  rowText: { flex: 1, gap: 2 },
  name: theme.type.headline,
  details: theme.type.subhead,
  low: { color: theme.colors.alert, fontFamily: theme.fonts.bold },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingVertical: theme.spacing.xs },
  chip: { alignItems: "center", backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.full, flexDirection: "row", gap: theme.spacing.xs, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { ...theme.type.caption, color: theme.colors.ink },
  empty: { gap: theme.spacing.md, padding: theme.spacing.mdl },
  emptyText: theme.type.body
}));
