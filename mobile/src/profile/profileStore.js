import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "medivoz.profile.v1";

// Quién usa este celular. El cuidador y el familiar atienden los medicamentos de otra persona.
export const ROLES = [
  { value: "patient", label: "Yo tomo los medicamentos", description: "MediVoz me avisa cada toma y me escucha.", icon: "person-outline", question: "¿Cómo te llamas?", summary: "Este celular lo usa" },
  { value: "caregiver", label: "Soy cuidador", description: "Organizo los medicamentos y las alarmas de otra persona.", icon: "heart-outline", question: "¿A quién cuidas?", summary: "Cuidas a" },
  { value: "family", label: "Soy familiar", description: "Quiero ver si se tomó sus medicamentos, sin cambiar nada.", icon: "people-outline", question: "¿De quién quieres estar pendiente?", summary: "Estás pendiente de" }
];

// `profileId` y `name` son de la persona que toma los medicamentos, no de quien sostiene el celular.
const EMPTY = Object.freeze({ role: null, profileId: null, name: "" });

let profile = EMPTY;
const listeners = new Set();

function set(next) {
  profile = next;
  listeners.forEach((listener) => listener());
  // Si el almacenamiento falla, la app sigue con el perfil en memoria.
  Promise.resolve()
    .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(profile)))
    .catch(() => {});
}

export function getProfile() {
  return profile;
}

export function subscribeProfile(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setProfile(role, person) {
  set({ role, profileId: person.id, name: person.name });
}

/** Vuelve a preguntar quién usa el celular (por ejemplo, si la persona ya no existe). */
export function forgetProfile() {
  set(EMPTY);
}

export async function loadProfile() {
  try {
    const stored = JSON.parse(await AsyncStorage.getItem(STORAGE_KEY));
    if (ROLES.some((role) => role.value === stored?.role) && Number.isInteger(stored.profileId)) {
      profile = { role: stored.role, profileId: stored.profileId, name: String(stored.name ?? "") };
    }
  } catch {
    // Perfil ilegible: se vuelve a preguntar.
  }
  return profile;
}

export function useProfile() {
  return useSyncExternalStore(subscribeProfile, getProfile, getProfile);
}

/** Nombre de la persona atendida cuando no es quien usa el celular; vacío si es la misma. */
export function otherPersonOf(current) {
  return current.role && current.role !== "patient" ? current.name : "";
}

/** El familiar solo consulta. */
export function isReadOnly(current) {
  return current.role === "family";
}
