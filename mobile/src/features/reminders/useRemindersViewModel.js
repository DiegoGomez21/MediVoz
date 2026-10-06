import { useCallback, useEffect, useState } from "react";

import { getMedications } from "../medications/medicationsService";
import { createReminder, deleteReminder, getTodayReminders, markReminderTaken, updateReminder } from "./remindersService";

export function useRemindersViewModel() {
  const [medications, setMedications] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [takenReminderIds, setTakenReminderIds] = useState([]);
  const [takingReminderIds, setTakingReminderIds] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const loadReminders = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const [loadedMedications, loadedReminders] = await Promise.all([getMedications(), getTodayReminders()]);
      setMedications(loadedMedications);
      setReminders(loadedReminders);
      setTakenReminderIds([]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No fue posible cargar los recordatorios.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const saveReminder = useCallback(async (reminder) => {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const createdReminder = await createReminder(reminder);
      setReminders((currentReminders) => [...currentReminders, createdReminder].sort((first, second) => first.time_of_day.localeCompare(second.time_of_day)));
      return createdReminder;
    } catch (error) {
      const message = error instanceof Error ? error.message : "No fue posible guardar el recordatorio.";
      setErrorMessage(message);
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const confirmTaken = useCallback(async (reminderId) => {
    setTakingReminderIds((currentIds) => [...currentIds, reminderId]);
    setErrorMessage(null);

    try {
      await markReminderTaken(reminderId);
      setTakenReminderIds((currentIds) => [...currentIds, reminderId]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No fue posible confirmar la toma.";
      setErrorMessage(message);
      throw error;
    } finally {
      setTakingReminderIds((currentIds) => currentIds.filter((id) => id !== reminderId));
    }
  }, []);

  const updateReminderRecord = useCallback(async (reminderId, reminder) => {
    const updatedReminder = await updateReminder(reminderId, reminder);
    setReminders((currentReminders) => currentReminders.map((currentReminder) => currentReminder.id === reminderId ? updatedReminder : currentReminder).filter((currentReminder) => currentReminder.is_active));
    return updatedReminder;
  }, []);

  const removeReminder = useCallback(async (reminderId) => {
    await deleteReminder(reminderId);
    setReminders((currentReminders) => currentReminders.filter((reminder) => reminder.id !== reminderId));
  }, []);

  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);

  return {
    medications,
    reminders,
    takenReminderIds,
    takingReminderIds,
    isLoading,
    isSaving,
    errorMessage,
    loadReminders,
    saveReminder,
    confirmTaken,
    updateReminder: updateReminderRecord,
    removeReminder
  };
}
