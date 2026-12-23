import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

import { askJson } from "../../api/client";

// Leer varias medicinas le toma al servidor entre 5 y 10 segundos; con mala señal, subir la foto pesa más.
const READ_TIMEOUT_MS = 75000;
// El mismo tope del servidor, en letras de base64: unos 9 MB.
const MAX_BASE64 = 12000000;
const PHOTO_OPTIONS = { base64: true, mediaTypes: ["images"], quality: 0.6 };
const SERVER_IMAGES = ["image/png", "image/webp"];
const NO_CAMERA = "Para tomar la foto, permite la cámara a MediVoz en los ajustes del celular. También puedes elegir una foto que ya tengas.";

/** Borra la copia de la orden que queda en el teléfono (RNF-02). La foto original de la galería no se toca. */
export function discardOrder(file) {
  if (!file?.uri?.startsWith("file:")) {
    return;
  }
  try {
    const copy = new File(file.uri);
    if (copy.exists) {
      copy.delete();
    }
  } catch (error) {
    console.warn("MediVoz: could not delete the copy of an order", error);
  }
}

function checked(file) {
  if (!file.data_base64) {
    throw new Error("No pude abrir ese archivo. Prueba con otro.");
  }
  if (file.data_base64.length > MAX_BASE64) {
    discardOrder(file);
    throw new Error("Ese archivo es muy pesado. Prueba con una foto de la orden.");
  }
  return file;
}

function photoOf(result) {
  if (result.canceled) {
    return null;
  }
  const [photo] = result.assets;
  return checked({ uri: photo.uri, isImage: true, mime_type: SERVER_IMAGES.includes(photo.mimeType) ? photo.mimeType : "image/jpeg", data_base64: photo.base64 });
}

// Las tres maneras de traer la orden devuelven { uri, isImage, mime_type, data_base64 }, o null si la persona se arrepiente.
export async function takePhoto() {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error(NO_CAMERA);
  }
  return photoOf(await ImagePicker.launchCameraAsync(PHOTO_OPTIONS));
}

export async function pickPhoto() {
  return photoOf(await ImagePicker.launchImageLibraryAsync(PHOTO_OPTIONS));
}

export async function pickPdf() {
  const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf" });
  if (result.canceled) {
    return null;
  }
  const [document] = result.assets;
  // En la web el archivo ya viene en base64, a veces como dirección "data:".
  const data = document.uri.startsWith("file:") ? await new File(document.uri).base64() : (document.base64 ?? document.uri).split(",").pop();
  return checked({ uri: document.uri, isImage: false, mime_type: "application/pdf", data_base64: data });
}

/** Medicinas leídas en la orden, listas para revisar. No guarda nada. */
export async function readOrder({ mime_type, data_base64 }) {
  const { medications } = await askJson("/orders/read", { files: [{ mime_type, data_base64 }], allow_ai: true }, READ_TIMEOUT_MS);
  return medications;
}
