import { deleteRequest, getJson, patchJson, postJson } from "../../api/client";

export function getMedications() {
  return getJson("/medications");
}

export function createMedication(medication) {
  return postJson("/medications", medication);
}

export function updateMedication(medicationId, medication) {
  return patchJson(`/medications/${medicationId}`, medication);
}

export function deleteMedication(medicationId) {
  return deleteRequest(`/medications/${medicationId}`);
}
