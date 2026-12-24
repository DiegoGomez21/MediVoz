import { useCallback, useEffect, useState } from "react";

import { keepIfSame, recall, remember, seenKey } from "../../api/lastSeen";
import { useOffline } from "../../api/offline";
import { useRetry } from "../../utils/useRetry";
import { getReminders, updateReminder } from "../reminders/remindersService";
import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";

function messageOf(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

/**
 * Recordatorios de una medicina, por hora. Al cambiar la pauta el servidor conserva apagados los que ya
 * tienen tomas registradas: esos son historia, no horas en pausa.
 */
export function timesOf(medication, reminders) {
  return reminders
    .filter((reminder) => reminder.medication_id === medication.id)
    .filter((reminder) => reminder.is_active || !medication.schedule || medication.schedule.times.includes(reminder.time_of_day))
    .sort((first, second) => first.time_of_day.localeCompare(second.time_of_day));
}

export function useMedicationsViewModel() {
  const [lastSeen] = useState(() => recall("medications"));
  const [medications, setMedications] = useState(lastSeen?.medications ?? []);
  const [reminders, setReminders] = useState(lastSeen?.reminders ?? []);
  const [isLoading, setIsLoading] = useState(!lastSeen);
  // Distingue "no hay medicamentos" de "no se pudieron cargar".
  const [hasLoaded, setHasLoaded] = useState(Boolean(lastSeen));
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const loadMedications = useCallback(async ({ silent = false } = {}) => {
    const key = seenKey();
    setIsLoading(!silent);
    setErrorMessage(null);

    try {
      const [loadedMedications, loadedReminders] = await Promise.all([getMedications(), getReminders()]);
      setMedications(keepIfSame(loadedMedications));
      setReminders(keepIfSame(loadedReminders));
      setHasLoaded(true);
      remember("medications", key, { medications: loadedMedications, reminders: loadedReminders });
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible cargar las medicinas."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const runSaving = useCallback(async (action, fallback) => {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const result = await action();
      // Las horas y los días que alcanza dependen del cambio. Ya quedó guardado: si esta lectura falla, no es un error.
      const [freshMedications, freshReminders] = await Promise.all([getMedications(), getReminders()]).catch(() => []);
      if (freshMedications) {
        setMedications(freshMedications);
        setReminders(freshReminders);
        remember("medications", seenKey(), { medications: freshMedications, reminders: freshReminders });
      }
      return result;
    } catch (error) {
      setErrorMessage(messageOf(error, fallback));
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const saveMedication = useCallback((medication) => runSaving(async () => {
    const createdMedication = await createMedication(medication);
    setMedications((currentMedications) => [...currentMedications, createdMedication]);
    return createdMedication;
  }, "No fue posible guardar la medicina."), [runSaving]);

  const updateMedicationRecord = useCallback((medicationId, medication) => runSaving(async () => {
    const updatedMedication = await updateMedication(medicationId, medication);
    setMedications((currentMedications) => currentMedications.map((currentMedication) => currentMedication.id === medicationId ? updatedMedication : currentMedication));
    return updatedMedication;
  }, "No fue posible guardar los cambios."), [runSaving]);

  const removeMedication = useCallback((medicationId) => runSaving(async () => {
    await deleteMedication(medicationId);
    setMedications((currentMedications) => currentMedications.filter((medication) => medication.id !== medicationId));
  }, "No fue posible eliminar la medicina."), [runSaving]);

  // Pausar apaga las alarmas de la medicina sin borrar sus horas.
  const setPaused = useCallback((medication, paused) => runSaving(async () => {
    for (const reminder of timesOf(medication, reminders)) {
      if (reminder.is_active === paused) {
        await updateReminder(reminder.id, { is_active: !paused });
      }
    }
  }, paused ? "No fue posible pausar los avisos." : "No fue posible volver a encender los avisos."), [reminders, runSaving]);

  useEffect(() => {
    void loadMedications({ silent: Boolean(lastSeen) });
  }, [lastSeen, loadMedications]);

  const { savedAt } = useOffline();
  const refresh = useCallback(() => void loadMedications({ silent: true }), [loadMedications]);
  useRetry(Boolean(savedAt), refresh);

  return {
    medications,
    reminders,
    isLoading,
    hasLoaded,
    isSaving,
    errorMessage,
    loadMedications,
    saveMedication,
    updateMedication: updateMedicationRecord,
    removeMedication,
    setPaused
  };
}
