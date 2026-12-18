import { useCallback, useEffect, useState } from "react";

import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";

function messageOf(error, fallback) {
  return error instanceof Error ? error.message : fallback;
}

export function useMedicationsViewModel() {
  const [medications, setMedications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  // Distingue "no hay medicamentos" de "no se pudieron cargar".
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const loadMedications = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const loadedMedications = await getMedications();
      setMedications(loadedMedications);
      setHasLoaded(true);
    } catch (error) {
      setErrorMessage(messageOf(error, "No fue posible cargar los medicamentos."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const runSaving = useCallback(async (action, fallback) => {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      return await action();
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
  }, "No fue posible guardar el medicamento."), [runSaving]);

  const updateMedicationRecord = useCallback((medicationId, medication) => runSaving(async () => {
    const updatedMedication = await updateMedication(medicationId, medication);
    setMedications((currentMedications) => currentMedications.map((currentMedication) => currentMedication.id === medicationId ? updatedMedication : currentMedication));
    return updatedMedication;
  }, "No fue posible actualizar el medicamento."), [runSaving]);

  const removeMedication = useCallback((medicationId) => runSaving(async () => {
    await deleteMedication(medicationId);
    setMedications((currentMedications) => currentMedications.filter((medication) => medication.id !== medicationId));
  }, "No fue posible eliminar el medicamento."), [runSaving]);

  useEffect(() => {
    void loadMedications();
  }, [loadMedications]);

  return {
    medications,
    isLoading,
    hasLoaded,
    isSaving,
    errorMessage,
    loadMedications,
    saveMedication,
    updateMedication: updateMedicationRecord,
    removeMedication
  };
}
