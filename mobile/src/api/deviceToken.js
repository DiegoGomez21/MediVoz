import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// La clave de este celular: con ella el servidor sabe qué personas puede ver. En Android y iPhone queda cifrada.
const KEY = "medivoz.device.v1";

const store = Platform.OS === "web"
  ? { read: () => AsyncStorage.getItem(KEY), write: (token) => AsyncStorage.setItem(KEY, token), remove: () => AsyncStorage.removeItem(KEY) }
  : { read: () => SecureStore.getItemAsync(KEY), write: (token) => SecureStore.setItemAsync(KEY, token), remove: () => SecureStore.deleteItemAsync(KEY) };

let loading = null;

/** Devuelve la clave guardada; la primera vez la pide con `create`. Varias peticiones a la vez comparten la misma. */
export function deviceToken(create) {
  loading ??= (async () => {
    const saved = await store.read();
    if (saved) {
      return saved;
    }
    const token = await create();
    // Si no se puede guardar, falla aquí: seguir con una clave que se pierde al cerrar dejaría los datos sin dueño.
    await store.write(token);
    return token;
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** El servidor ya no conoce `token`: la próxima petición pide otra clave. Una respuesta tardía no borra la nueva. */
export async function forgetDeviceToken(token) {
  if ((await store.read()) === token) {
    loading = null;
    await store.remove();
  }
}
