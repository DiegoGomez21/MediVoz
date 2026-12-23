import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

import { pickPdf, readOrder, takePhoto } from "./ordersService";

const mockDeleted = [];
jest.mock("expo-image-picker", () => ({ launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(), requestCameraPermissionsAsync: jest.fn() }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({
  File: class {
    constructor(uri) { this.uri = uri; }
    exists = true;
    base64 = async () => "UERG";
    delete() { mockDeleted.push(this.uri); }
  }
}));

describe("ordersService", () => {
  beforeEach(() => {
    mockDeleted.length = 0;
    global.fetch = jest.fn();
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
  });

  it("takes a photo and reads it with the AI permission", async () => {
    ImagePicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///a.jpg", mimeType: "image/heic", base64: "QUJD" }] });
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ medications: [] }) });

    await expect(readOrder(await takePhoto())).resolves.toEqual([]);

    expect(global.fetch.mock.calls[0][0]).toMatch(/\/orders\/read$/);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ files: [{ mime_type: "image/jpeg", data_base64: "QUJD" }], allow_ai: true });
  });

  it("explains what to do without the camera", async () => {
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });

    await expect(takePhoto()).rejects.toThrow("permite la cámara");
  });

  it("refuses and deletes a file the server would not take", async () => {
    ImagePicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///big.jpg", base64: "x".repeat(12000001) }] });

    await expect(takePhoto()).rejects.toThrow("muy pesado");
    expect(mockDeleted).toEqual(["file:///big.jpg"]);
  });

  it("reads a PDF from the phone and from the web, and accepts a change of mind", async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///o.pdf" }] });
    DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: false, assets: [{ uri: "blob:1", base64: "data:application/pdf;base64,V0VC" }] });
    DocumentPicker.getDocumentAsync.mockResolvedValueOnce({ canceled: true, assets: null });

    expect((await pickPdf()).data_base64).toBe("UERG");
    expect((await pickPdf()).data_base64).toBe("V0VC");
    expect(await pickPdf()).toBeNull();
  });
});
