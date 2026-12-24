import { forgetProfile, getProfile, setProfile } from "../profile/profileStore";
import { ApiError, askJson, deleteRequest, getJson, onDataChanged, postJson } from "./client";
import { forgetDeviceToken } from "./deviceToken";

describe("API client", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
    forgetProfile();
  });

  it("tells listeners when a change succeeds, but not on reads or failures", async () => {
    const listener = jest.fn();
    const stop = onDataChanged(listener);
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    await getJson("/reminders");
    expect(listener).not.toHaveBeenCalled();
    await postJson("/reminders/1/taken");
    expect(listener).toHaveBeenCalledTimes(1);

    global.fetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) });
    await expect(postJson("/reminders", {})).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    await deleteRequest("/reminders/1");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("explains in Spanish that the server cannot be reached", async () => {
    global.fetch.mockRejectedValue(new TypeError("Network request failed"));

    const request = getJson("/medications");

    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toThrow("MediVoz no tiene conexión. Revisa el Wi-Fi o los datos del celular e inténtalo de nuevo.");
  });

  it("stops waiting for a server that never answers", async () => {
    jest.useFakeTimers();
    global.fetch.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("Aborted")));
    }));

    const request = expect(getJson("/medications")).rejects.toThrow("La conexión está muy lenta. Inténtalo de nuevo en un momento.");
    await jest.advanceTimersByTimeAsync(20000);

    await request;
    jest.useRealTimers();
  });

  it("does not make the screens load again after a question that changes nothing", async () => {
    const listener = jest.fn();
    const stop = onDataChanged(listener);
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ text: "hola" }) });

    await expect(askJson("/voice/transcribe", {}, 1000)).resolves.toEqual({ text: "hola" });

    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it("shows the explanation the API gives when an external service fails", async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 503, json: async () => ({ detail: "No fue posible consultar la fuente oficial del INVIMA." }) });

    await expect(postJson("/catalog/update")).rejects.toThrow("No fue posible consultar la fuente oficial del INVIMA.");
  });

  it("uses a generic message for unexpected server errors", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      }
    });

    await expect(getJson("/medications")).rejects.toThrow("Algo falló en MediVoz. Inténtalo de nuevo en un momento.");
  });

  it("does not show the technical detail of a validation error", async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({ detail: "Medication does not exist" }) });

    await expect(postJson("/reminders", {})).rejects.toThrow("Algunos datos no son válidos. Revísalos e inténtalo de nuevo.");
  });

  it("tells the user that a record no longer exists", async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({ detail: "Reminder not found" }) });

    const request = deleteRequest("/reminders/9");

    await expect(request).rejects.toThrow("Eso ya no está guardado. Vuelve a abrir la pantalla.");
    await expect(request).rejects.toMatchObject({ status: 404 });
  });

  it("sends the server token on every request when the build has one", async () => {
    process.env.EXPO_PUBLIC_API_TOKEN = "s3creto";
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    await getJson("/medications");
    await postJson("/reminders/1/taken", { note: "x" });

    expect(global.fetch.mock.calls[0][1].headers).toEqual({ Authorization: "Bearer s3creto", "X-Device-Token": "clave-de-prueba" });
    expect(global.fetch.mock.calls[1][1].headers).toMatchObject({ Authorization: "Bearer s3creto", "Content-Type": "application/json" });
    delete process.env.EXPO_PUBLIC_API_TOKEN;
  });

  it("names the chosen person in every request", async () => {
    setProfile("caregiver", { id: 7, name: "María" });
    global.fetch.mockResolvedValue({ ok: true, json: async () => [] });

    await getJson("/medications");

    expect(global.fetch.mock.calls[0][1].headers["X-Profile-Id"]).toBe("7");
  });

  it("asks again who uses the app when the chosen person no longer exists", async () => {
    setProfile("patient", { id: 7, name: "Diego" });
    global.fetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({ detail: "Profile not found" }) });

    await expect(getJson("/medications")).rejects.toThrow("Elige de nuevo quién usa MediVoz.");

    expect(getProfile().role).toBeNull();
  });

  it("keeps the chosen person when a late answer was about another one", async () => {
    setProfile("caregiver", { id: 7, name: "María" });
    global.fetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({ detail: "Profile not found" }) });

    await expect(getJson("/reminders", 3)).rejects.toThrow("Elige de nuevo quién usa MediVoz.");

    expect(getProfile().profileId).toBe(7);
  });

  it("starts over when the server no longer knows this phone", async () => {
    setProfile("patient", { id: 7, name: "Diego" });
    global.fetch.mockResolvedValue({ ok: false, status: 401, json: async () => ({ detail: "Device not linked" }) });

    await expect(getJson("/medications")).rejects.toThrow("Este celular se desconectó de MediVoz.");

    expect(forgetDeviceToken).toHaveBeenCalledWith("clave-de-prueba");
    expect(getProfile().role).toBeNull();
  });

  it("shows the explanation the API gives for a used code or a missing permission", async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 410, json: async () => ({ detail: "Ese código ya no sirve." }) });

    await expect(postJson("/invites/redeem", { code: "ABCDEFGH" })).rejects.toThrow("Ese código ya no sirve.");
  });
});
