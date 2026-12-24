import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { onDataChanged } from "../../api/client";
import { keepIfSame, recall, remember, seenKey } from "../../api/lastSeen";
import { useOffline } from "../../api/offline";
import { useRetry } from "../../utils/useRetry";
import { getMedications } from "../medications/medicationsService";
import {
  getAdherence,
  getTodayReminders,
  markReminderSkipped,
  markReminderTaken,
  undoReminderDose
} from "./remindersService";

function messageOf(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

export function useRemindersViewModel() {
  const [lastSeen] = useState(() => recall("today"));
  const [medications, setMedications] = useState(lastSeen?.medications ?? []);
  const [reminders, setReminders] = useState(lastSeen?.reminders ?? []);
  const [adherence, setAdherence] = useState(lastSeen?.adherence ?? null);
  const [busyReminderIds, setBusyReminderIds] = useState([]);
  const [isLoading, setIsLoading] = useState(!lastSeen);
  // Distingue "no hay tomas" de "no se pudieron cargar".
  const [hasLoaded, setHasLoaded] = useState(Boolean(lastSeen));
  const [errorMessage, setErrorMessage] = useState(null);
  const { savedAt, pending } = useOffline();
  const isActing = useRef(false);

  const fetchEverything = useCallback(async () => {
    const key = seenKey();
    const [loadedMedications, todayReminders, adherenceReport] = await Promise.all([
      getMedications(),
      getTodayReminders(),
      getAdherence(7)
    ]);
    setMedications(keepIfSame(loadedMedications));
    setReminders(keepIfSame(todayReminders));
    setAdherence(keepIfSame(adherenceReport));
    setHasLoaded(true);
    remember("today", key, { medications: loadedMedications, reminders: todayReminders, adherence: adherenceReport });
  }, []);

  const loadReminders = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      await fetchEverything();
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible cargar las tomas."));
    } finally {
      setIsLoading(false);
    }
  }, [fetchEverything]);

  // Después de un cambio se vuelve a leer todo sin mostrar el indicador de carga:
  // el inventario y la adherencia dependen de cada toma.
  const refresh = useCallback(async () => {
    try {
      await fetchEverything();
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible actualizar las tomas."));
    }
  }, [fetchEverything]);

  // Registra una o varias tomas seguidas ("Ya me las tomé") y después vuelve a leer el día.
  const runOnReminders = useCallback(async (reminderIds, action, fallback) => {
    isActing.current = true;
    setBusyReminderIds((currentIds) => [...currentIds, ...reminderIds]);
    setErrorMessage(null);

    try {
      for (const reminderId of reminderIds) {
        await action(reminderId);
      }
      await refresh();
    } catch (error) {
      // Si alcanzó a registrar alguna, la pantalla debe mostrarla.
      if (reminderIds.length > 1) {
        await refresh();
      }
      setErrorMessage(messageOf(error, fallback));
      throw error;
    } finally {
      isActing.current = false;
      setBusyReminderIds((currentIds) => currentIds.filter((id) => !reminderIds.includes(id)));
    }
  }, [refresh]);

  const confirmTaken = useCallback(
    (...reminderIds) => runOnReminders(reminderIds, (id) => markReminderTaken(id), "No fue posible confirmar la toma."),
    [runOnReminders]
  );

  const skipDose = useCallback(
    (...reminderIds) => runOnReminders(reminderIds, (id) => markReminderSkipped(id), "No fue posible omitir la toma."),
    [runOnReminders]
  );

  const undoDose = useCallback(
    (...reminderIds) => runOnReminders(reminderIds, (id) => undoReminderDose(id), "No fue posible deshacer el registro."),
    [runOnReminders]
  );

  useEffect(() => {
    void (lastSeen ? refresh() : loadReminders());
  }, [lastSeen, loadReminders, refresh]);

  const refreshIfIdle = useCallback(() => {
    if (!isActing.current) {
      void refresh();
    }
  }, [refresh]);
  useRetry(Boolean(errorMessage || savedAt || pending), refreshIfIdle);

  // Una toma registrada desde la alarma, o abrir la app al otro día, también cambia lo que se ve.
  useEffect(() => {
    const stopListeningData = onDataChanged(refreshIfIdle);
    const appState = AppState.addEventListener("change", (state) => state === "active" && refreshIfIdle());
    return () => {
      stopListeningData();
      appState.remove();
    };
  }, [refreshIfIdle]);

  return {
    medications,
    reminders,
    adherence,
    busyReminderIds,
    isLoading,
    hasLoaded,
    errorMessage,
    loadReminders,
    confirmTaken,
    skipDose,
    undoDose
  };
}
