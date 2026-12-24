import { deleteRequest, getJson, postJson, putJson } from "../../api/client";
import { getProfile } from "../../profile/profileStore";

export const INTENSITIES = [
  { value: 1, label: "Leve" },
  { value: 2, label: "Moderado" },
  { value: 3, label: "Fuerte" }
];

export const COMMON_SYMPTOMS = ["Dolor de cabeza", "Mareo", "Náuseas", "Cansancio", "Dolor de estómago", "Falta de aire"];

export const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((value) => ({ value, label: value }));

// Señales en las que lo primero es pedir ayuda, no anotarlas.
const URGENT = /pecho|falta de aire|ahog|respir|desmay|convulsi|par[aá]lisis|no puedo (mover|hablar)/i;

export function isUrgent(name, intensity) {
  return URGENT.test(name) || intensity === 3;
}

export function getSymptoms(days = 30) {
  return getJson(`/symptoms?days=${days}`);
}

export function createSymptom(symptom) {
  return postJson("/symptoms", symptom);
}

export function deleteSymptom(symptomId) {
  return deleteRequest(`/symptoms/${symptomId}`);
}

const medicalPath = () => `/profiles/${getProfile().profileId}/medical`;

export function getMedical() {
  return getJson(medicalPath());
}

export function saveMedical(medical) {
  return putJson(medicalPath(), medical);
}

/** «2/5/1948» → «1948-05-02»; vacío → null; una fecha imposible → undefined. */
export function parseBirthDate(text) {
  if (!text.trim()) {
    return null;
  }
  const match = text.trim().match(/^(\d{1,2})[/ .-](\d{1,2})[/ .-](\d{4})$/);
  if (!match) {
    return undefined;
  }
  const [day, month, year] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  const isReal = date.getMonth() === month - 1 && date.getDate() === day && year >= 1900 && date <= new Date();
  return isReal ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : undefined;
}

/** «1948-05-02» → «2/5/1948». */
export function formatBirthDate(isoDate) {
  return isoDate ? isoDate.split("-").map(Number).reverse().join("/") : "";
}
