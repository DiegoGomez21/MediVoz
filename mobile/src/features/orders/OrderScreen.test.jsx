import React from "react";
import { act, create } from "react-test-renderer";

import { findButton, findInput, press, typeInto, visibleText } from "../../testUtils";
import { getSettings, updateSetting } from "../../settings/settingsStore";
import { OrderScreen } from "./OrderScreen";
import { discardOrder, pickPdf, readOrder, takePhoto } from "./ordersService";

jest.mock("./ordersService", () => ({ discardOrder: jest.fn(), pickPdf: jest.fn(), pickPhoto: jest.fn(), readOrder: jest.fn(), takePhoto: jest.fn() }));
jest.mock("../catalog/catalogService", () => ({ searchCatalog: jest.fn().mockResolvedValue([]) }));

const PHOTO = { uri: "file:///cache/orden.jpg", isImage: true, mime_type: "image/jpeg", data_base64: "QUJD" };
const SCHEDULE = { frequency_type: "every_hours", frequency_value: 12, times: ["08:00", "20:00"], days_of_week: [1, 2, 3, 4, 5, 6, 7], dose_quantity: 1, start_date: "2026-12-23", end_date: null, instructions: null };
const losartan = { name: "Losartan", dose_label: "50 mg · Tableta", stock_quantity: 60, critical_stock_quantity: 5, catalog_cum: "1-1", pharmaceutical_form: "Tableta", schedule: SCHEDULE, written: "1 tableta cada 12 horas", needs_review: false, already_saved: false };
const syrup = { ...losartan, name: "Flucetamol", dose_label: "Jarabe", pharmaceutical_form: "Jarabe", stock_quantity: 0, catalog_cum: null, schedule: null, needs_review: true };

describe("OrderScreen", () => {
  let screen;
  let onSave;
  let onExit;

  async function render() {
    await act(async () => {
      screen = create(<OrderScreen backLabel="Tus medicinas" isSaving={false} onExit={onExit} onSave={onSave} />);
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    updateSetting("aiEnabled", true);
    onSave = jest.fn().mockResolvedValue({});
    onExit = jest.fn();
    takePhoto.mockResolvedValue(PHOTO);
    readOrder.mockResolvedValue([losartan, syrup]);
  });

  afterEach(async () => {
    await act(async () => screen.unmount());
  });

  it("shows each medicine to compare with the paper and saves only what the person confirms", async () => {
    await render();
    await press(screen, "Tomar una foto");

    expect(onSave).not.toHaveBeenCalled();
    expect(visibleText(screen)).toEqual(expect.arrayContaining(["Medicina 1 de 2", "Losartan", "En la orden leí: «1 tableta cada 12 horas»"]));
    await typeInto(screen, "Cuántas tienes", "29,5");
    await press(screen, "Sí, guardar");

    const { written: _w, needs_review: _n, already_saved: _a, ...saved } = losartan;
    expect(onSave).toHaveBeenCalledWith({ ...saved, stock_quantity: 29.5 });
    expect(visibleText(screen)).toEqual(expect.arrayContaining(["Medicina 2 de 2", "Aquí tengo dudas. Compárala con el papel antes de guardarla."]));

    await press(screen, "No guardar esta");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalled();
  });

  it("asks for the hours the order does not say, and keeps the rest", async () => {
    readOrder.mockResolvedValue([syrup]);
    await render();
    await press(screen, "Tomar una foto");

    expect(findButton(screen, "Sí, guardar")).toBeUndefined();
    await press(screen, "Poner las horas");
    expect(findInput(screen, "Nombre de la medicina").props.value).toBe("Flucetamol");
    await typeInto(screen, "Nombre de la medicina", "Fluimucil");
    await press(screen, "Guardar cambios");

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: "Fluimucil", dose_label: "Jarabe", pharmaceutical_form: "Jarabe" }));
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("needs_review");
  });

  it("does not save twice a medicine when the person goes back", async () => {
    await render();
    await press(screen, "Tomar una foto");
    await press(screen, "Sí, guardar");
    await press(screen, "Volver");

    expect(findButton(screen, "Sí, guardar")).toBeUndefined();
    expect(visibleText(screen)).toContain("Parece que ya tienes esta medicina guardada. Si algo cambió, ábrela en Medicinas.");
  });

  it("stays on the medicine when it could not be saved", async () => {
    onSave.mockRejectedValue(new Error("offline"));
    await render();
    await press(screen, "Tomar una foto");
    await press(screen, "Sí, guardar");

    expect(visibleText(screen)).toContain("Medicina 1 de 2");
  });

  it("asks permission before sending an order", async () => {
    updateSetting("aiEnabled", false);
    await render();
    expect(findButton(screen, "Tomar una foto")).toBeUndefined();

    await press(screen, "Permitir y seguir");

    expect(getSettings().aiEnabled).toBe(true);
    expect(findButton(screen, "Tomar una foto")).toBeDefined();
  });

  it("explains a failure, deletes the copy and lets the person try again", async () => {
    pickPdf.mockResolvedValue({ ...PHOTO, uri: "file:///cache/orden.pdf", isImage: false });
    readOrder.mockResolvedValue([]);
    await render();
    await press(screen, "Elegir un PDF");

    expect(visibleText(screen)).toContain("No encontré medicinas ahí. Toma la foto de cerca, con buena luz y con la hoja completa.");
    expect(discardOrder).toHaveBeenCalledWith(expect.objectContaining({ uri: "file:///cache/orden.pdf" }));
    expect(findButton(screen, "Tomar una foto")).toBeDefined();
  });

  it("forgets an answer that arrives after going back", async () => {
    let answer;
    readOrder.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await render();
    await act(async () => void findButton(screen, "Tomar una foto").props.onPress());
    await press(screen, "Volver");
    await act(async () => answer([losartan]));

    expect(visibleText(screen)).not.toContain("Losartan");
  });
});
