import { readThrough } from "../../api/offline";
import { getProfile } from "../../profile/profileStore";
import { deleteRequest, getJson, patchJson, postJson } from "../../api/client";

export function getMedications() {
  const { profileId } = getProfile();
  return readThrough("/medications", profileId, (timeoutMs) => getJson("/medications", profileId, timeoutMs));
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
