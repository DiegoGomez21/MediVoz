import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { onDataChanged } from "../../api/client";
import { useOffline } from "../../api/offline";
import { useRetry } from "../../utils/useRetry";
import { getPeople } from "../profiles/profilesService";
import { getTodayReminders, markReminderTaken, undoReminderDose } from "../reminders/remindersService";

/** El día de cada persona que cuida: [{ id, name, reminders }]; null mientras no se ha cargado. */
export function useCaregiverViewModel() {
  const [people, setPeople] = useState(null);
  const [busyPersonId, setBusyPersonId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const { savedAt, pending } = useOffline();

  const load = useCallback(async () => {
    try {
      const profiles = await getPeople();
      const days = await Promise.all(profiles.map((profile) => getTodayReminders(profile.id)));
      setPeople(profiles.map((profile, index) => ({ ...profile, reminders: days[index] })));
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error.message);
    }
  }, []);

  useRetry(Boolean(errorMessage || savedAt || pending), load);

  const runOn = useCallback(async (person, doses, action) => {
    setBusyPersonId(person.id);
    try {
      for (const reminder of doses) {
        await action(reminder.id, person.id);
      }
      await load();
    } catch (error) {
      await load();
      setErrorMessage(error.message);
      throw error;
    } finally {
      setBusyPersonId(null);
    }
  }, [load]);

  const confirmTaken = useCallback((person, doses) => runOn(person, doses, markReminderTaken), [runOn]);
  const undoTaken = useCallback((person, doses) => runOn(person, doses, undoReminderDose), [runOn]);

  // También cambia con una toma registrada desde la alarma o al volver a abrir la app.
  useEffect(() => {
    void load();
    const stopListeningData = onDataChanged(load);
    const appState = AppState.addEventListener("change", (state) => state === "active" && load());
    return () => {
      stopListeningData();
      appState.remove();
    };
  }, [load]);

  return { people, busyPersonId, errorMessage, load, confirmTaken, undoTaken };
}
