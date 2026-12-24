import { API_URL, deleteRequest, getJson, patchJson, postJson } from "../../api/client";
import { clearSaved, readThrough } from "../../api/offline";
import { forgetProfile, roleFor, setProfile } from "../../profile/profileStore";
import { keepPendingOf } from "../reminders/pendingDoses";

export const PRIVACY_URL = `${API_URL}/privacidad`;

/** Las personas que ve este celular; `role` es lo que puede hacer con cada una. */
export async function getProfiles(timeoutMs) {
  const people = await getJson("/profiles", undefined, timeoutMs);
  const ids = people.map((person) => person.id);
  // En el celular no queda nada de quien se borró o se desconectó.
  await Promise.all([clearSaved(ids), keepPendingOf(ids)]).catch(() => {});
  return people;
}

/** Lo mismo para mirar el día y programar alarmas: sin internet, las personas guardadas en el celular. */
export function getPeople() {
  return readThrough("/profiles", "all", getProfiles);
}

/** `role`: "patient" si la persona es quien tiene este celular, "caregiver" si la cuida. */
export function createProfile(name, role) {
  return postJson("/profiles", { name, role });
}

export function renameProfile(profileId, name) {
  return patchJson(`/profiles/${profileId}`, { name });
}

export function deleteProfile(profileId) {
  return deleteRequest(`/profiles/${profileId}`);
}

/** Código para conectar otro celular. Sin persona, ese celular recibe todas las que ve este. */
export function createInvite(profileId, role) {
  return postJson("/invites", { profile_id: profileId, role });
}

/** Conecta este celular con el código de otro y deja elegida a la persona que llegó. Devuelve las personas recibidas. */
export async function linkPhone(code) {
  const received = await postJson("/invites/redeem", { code });
  // El código ya se gastó: si falla esta consulta, se sigue con lo que llegó.
  const people = await getProfiles().catch(() => received);
  setProfile(roleFor(people), received[0]);
  return received;
}

export function getLinkedPhones(profileId) {
  return getJson(`/profiles/${profileId}/devices`);
}

export function unlinkPhone(profileId, accessId) {
  return deleteRequest(`/profiles/${profileId}/devices/${accessId}`);
}

/** Tras borrar o dejar a una persona: elige a otra o, si no queda ninguna, vuelve a preguntar quién usa el celular. */
export async function chooseRemaining() {
  const people = await getProfiles();
  if (people.length === 0) {
    forgetProfile();
  } else {
    setProfile(roleFor(people), people[0]);
  }
  return people;
}
