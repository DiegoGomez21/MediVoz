import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

import { getSettings } from "../settings/settingsStore";

function canVibrate() {
  return Platform.OS !== "web" && getSettings().hapticsEnabled;
}

// La vibración acompaña a la respuesta visual; nunca es la única señal.
export function notifySuccess() {
  if (canVibrate()) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }
}

export function notifyWarning() {
  if (canVibrate()) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }
}

export function tapLight() {
  if (canVibrate()) {
    Haptics.selectionAsync().catch(() => {});
  }
}
