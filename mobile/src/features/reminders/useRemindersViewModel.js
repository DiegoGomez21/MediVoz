import { useCallback, useEffect, useState } from "react";

import { getMedications } from "../medications/medicationsService";
import {
  createReminder,
  deleteReminder,
  getAdherence,
  getReminders,
  getTodayReminders,
  markReminderSkipped,
  markReminderTaken,
  undoReminderDose,
  updateReminder
} from "./remindersService";

function messageOf(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

export function useRemindersViewModel() {
  const [medications, setMedications] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [allReminders, setAllReminders] = useState([]);
  const [adherence, setAdherence] = useState(null);
  const [busyReminderIds, setBusyReminderIds] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  // Distingue "no hay recordatorios" de "no se pudieron cargar".
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const fetchEverything = useCallback(async () => {
    const [loadedMedications, todayReminders, everyReminder, adherenceReport] = await Promise.all([
      getMedications(),
      getTodayReminders(),
      getReminders(),
      getAdherence(7)
    ]);
    setMedications(loadedMedications);
    setReminders(todayReminders);
    setAllReminders(everyReminder);
    setAdherence(adherenceReport);
    setHasLoaded(true);
  }, []);

  const loadReminders = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      await fetchEverything();
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible cargar los recordatorios."));
    } finally {
      setIsLoading(false);
    }
  }, [fetchEverything]);

  // Después de un cambio se vuelve a leer todo sin mostrar el indicador de carga:
  // el inventario y la adherencia dependen de cada toma.
  const refresh = useCallback(async () => {
    try {
      await fetchEverything();
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible actualizar los recordatorios."));
    }
  }, [fetchEverything]);

  const runSaving = useCallback(async (action, fallback) => {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const result = await action();
      await refresh();
      return result;
    } catch (error) {
      setErrorMessage(messageOf(error, fallback));
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, [refresh]);

  const runOnReminder = useCallback(async (reminderId, action, fallback) => {
    setBusyReminderIds((currentIds) => [...currentIds, reminderId]);
    setErrorMessage(null);

    try {
      const result = await action();
      await refresh();
      return result;
    } catch (error) {
      setErrorMessage(messageOf(error, fallback));
      throw error;
    } finally {
      setBusyReminderIds((currentIds) => currentIds.filter((id) => id !== reminderId));
    }
  }, [refresh]);

  const saveReminder = useCallback((reminder) => runSaving(() => createReminder(reminder), "No fue posible guardar el recordatorio."), [runSaving]);

  const updateReminderRecord = useCallback(
    (reminderId, reminder) => runSaving(() => updateReminder(reminderId, reminder), "No fue posible actualizar el recordatorio."),
    [runSaving]
  );

  const removeReminder = useCallback(
    (reminderId) => runOnReminder(reminderId, () => deleteReminder(reminderId), "No fue posible eliminar el recordatorio."),
    [runOnReminder]
  );

  const setReminderActive = useCallback(
    (reminderId, isActive) => runOnReminder(reminderId, () => updateReminder(reminderId, { is_active: isActive }), "No fue posible cambiar el recordatorio."),
    [runOnReminder]
  );

  const confirmTaken = useCallback(
    (reminderId) => runOnReminder(reminderId, () => markReminderTaken(reminderId), "No fue posible confirmar la toma."),
    [runOnReminder]
  );

  const skipDose = useCallback(
    (reminderId) => runOnReminder(reminderId, () => markReminderSkipped(reminderId), "No fue posible omitir la toma."),
    [runOnReminder]
  );

  const undoDose = useCallback(
    (reminderId) => runOnReminder(reminderId, () => undoReminderDose(reminderId), "No fue posible deshacer el registro."),
    [runOnReminder]
  );

  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);

  return {
    medications,
    reminders,
    allReminders,
    adherence,
    busyReminderIds,
    isLoading,
    hasLoaded,
    isSaving,
    errorMessage,
    loadReminders,
    saveReminder,
    updateReminder: updateReminderRecord,
    removeReminder,
    setReminderActive,
    confirmTaken,
    skipDose,
    undoDose
  };
}
