import { getJson, patchJson, postJson } from "../../api/client";

export function getProfiles() {
  return getJson("/profiles");
}

export function createProfile(name) {
  return postJson("/profiles", { name });
}

export function renameProfile(profileId, name) {
  return patchJson(`/profiles/${profileId}`, { name });
}
