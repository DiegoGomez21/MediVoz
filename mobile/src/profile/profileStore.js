import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "medivoz.profile.v1";

// Quién usa este celular. El cuidador y el familiar atienden los medicamentos de otra persona.
export const ROLES = [
  { value: "patient", label: "Yo tomo las medicinas", description: "MediVoz me avisa cada toma y me escucha.", icon: "person-outline", question: "¿Cómo te llamas?", summary: "Este celular lo usa" },
  { value: "caregiver", label: "Soy cuidador", description: "Organizo las medicinas y las alarmas de otras personas.", icon: "heart-outline", question: "¿A quién cuidas?", summary: "Cuidas a" },
  { value: "family", label: "Soy familiar", description: "Quiero ver si se tomó sus medicinas, sin cambiar nada.", icon: "people-outline", question: "¿De quién quieres estar pendiente?", summary: "Estás pendiente de" }
];

/**
 * Cómo se usa un celular según las personas que ve y su permiso con cada una (`person.role`, que da el servidor):
 * "patient" es quien lo sostiene, "caregiver" alguien a quien cuida y "family" alguien a quien solo consulta.
 */
export function roleFor(people) {
  if (people.every((person) => person.role === "family")) {
    return "family";
  }
  return people.length === 1 ? people[0].role : "caregiver";
}

// `profileId` y `name` son de la persona elegida, no siempre de quien sostiene el celular; `access` es el permiso con ella.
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
  set({ role, profileId: person.id, name: person.name, access: person.role });
}

/** Vuelve a preguntar quién usa el celular (por ejemplo, si la persona ya no existe). */
export function forgetProfile() {
  set(EMPTY);
}

export async function loadProfile() {
  try {
    const stored = JSON.parse(await AsyncStorage.getItem(STORAGE_KEY));
    if (ROLES.some((role) => role.value === stored?.role) && Number.isInteger(stored.profileId)) {
      profile = { role: stored.role, profileId: stored.profileId, name: String(stored.name ?? ""), access: stored.access };
    }
  } catch {
    // Perfil ilegible: se vuelve a preguntar.
  }
  return profile;
}

export function useProfile() {
  return useSyncExternalStore(subscribeProfile, getProfile, getProfile);
}

/** Nombre de la persona atendida cuando no es quien usa el celular; vacío si es la misma (también el cuidador con sus propios datos). */
export function otherPersonOf(current) {
  return current.role && current.role !== "patient" && current.access !== "patient" ? current.name : "";
}

/** El familiar solo consulta. */
export function isReadOnly(current) {
  return current.role === "family" || current.access === "family";
}
