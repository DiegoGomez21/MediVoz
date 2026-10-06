import { useCallback, useEffect, useState } from "react";

import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";

export function useMedicationsViewModel() {
  const [medications, setMedications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const loadMedications = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const loadedMedications = await getMedications();
      setMedications(loadedMedications);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "No fue posible cargar los medicamentos.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const saveMedication = useCallback(async (medication) => {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const createdMedication = await createMedication(medication);
      setMedications((currentMedications) => [...currentMedications, createdMedication]);
      return createdMedication;
    } catch (error) {
      const message = error instanceof Error ? error.message : "No fue posible guardar el medicamento.";
      setErrorMessage(message);
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const updateMedicationRecord = useCallback(async (medicationId, medication) => {
    const updatedMedication = await updateMedication(medicationId, medication);
    setMedications((currentMedications) => currentMedications.map((currentMedication) => currentMedication.id === medicationId ? updatedMedication : currentMedication));
    return updatedMedication;
  }, []);

  const removeMedication = useCallback(async (medicationId) => {
    await deleteMedication(medicationId);
    setMedications((currentMedications) => currentMedications.filter((medication) => medication.id !== medicationId));
  }, []);

  useEffect(() => {
    void loadMedications();
  }, [loadMedications]);

  return {
    medications,
    isLoading,
    isSaving,
    errorMessage,
    loadMedications,
    saveMedication,
    updateMedication: updateMedicationRecord,
    removeMedication
  };
}
