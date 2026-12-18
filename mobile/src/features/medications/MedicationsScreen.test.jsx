import React from "react";
import { act, create } from "react-test-renderer";

import { findButton, findInput, press, typeInto, visibleText } from "../../testUtils";

import { searchCatalog } from "../catalog/catalogService";
import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";
import { MedicationsScreen } from "./MedicationsScreen";

jest.mock("./medicationsService", () => ({
  createMedication: jest.fn(),
  deleteMedication: jest.fn(),
  getMedications: jest.fn(),
  updateMedication: jest.fn()
}));
jest.mock("../catalog/catalogService", () => ({ searchCatalog: jest.fn() }));

const SUGGESTION = {
  cum: "19965332-2",
  name: "Losartan",
  product_name: "Losartan",
  active_ingredient: "Losartan potasico",
  concentration: "50 mg",
  pharmaceutical_form: "Tableta recubierta",
  administration_route: "Oral",
  presentation: "Caja por 30 tabletas",
  laboratory: "Memphis Products S.A.",
  dose_label: "50 mg · Tableta recubierta"
};

// Pauta por defecto de un medicamento nuevo: una vez al día a las 8, desde hoy y sin fecha final.
const ONCE_A_DAY = {
  frequency_type: "times_per_day",
  frequency_value: 1,
  times: ["08:00"],
  days_of_week: [1, 2, 3, 4, 5, 6, 7],
  dose_quantity: 1,
  start_date: "2026-12-17",
  end_date: null,
  instructions: null
};

async function fillNameAndDose(screen) {
  await typeInto(screen, "Nombre del medicamento", "Amoxicilina");
  await typeInto(screen, "Dosis o presentación del medicamento", "500 mg");
}

async function render() {
  let screen;
  await act(async () => {
    screen = create(<MedicationsScreen />);
  });
  return screen;
}

// El autocompletado espera a que el usuario deje de escribir antes de consultar el catálogo.
async function waitForCatalog() {
  await act(async () => {
    jest.advanceTimersByTime(300);
  });
}

describe("MedicationsScreen", () => {
  let screen;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 17, 10, 0));
    searchCatalog.mockResolvedValue([]);
  });

  afterEach(() => {
    act(() => screen?.unmount());
    jest.useRealTimers();
  });

  it("shows medications loaded from the API", async () => {
    getMedications.mockResolvedValue([{ id: 1, name: "Metformina", dose_label: "500 mg", stock_quantity: 12, critical_stock_quantity: 3, is_stock_low: false }]);

    screen = await render();

    expect(visibleText(screen)).toContain("Metformina");
    expect(visibleText(screen)).toContain("500 mg");
    expect(visibleText(screen)).toContain("12 unidades");
    // Con medicamentos registrados el formulario espera detrás del botón "Agregar".
    expect(findInput(screen, "Nombre del medicamento")).toBeUndefined();
  });

  it("opens the form right away when there are no medications", async () => {
    getMedications.mockResolvedValue([]);

    screen = await render();

    expect(findInput(screen, "Nombre del medicamento")).toBeDefined();
    expect(visibleText(screen)).toContain("Aún no hay medicamentos registrados.");
  });

  it("creates a medication with the form values", async () => {
    getMedications.mockResolvedValue([]);
    createMedication.mockResolvedValue({ id: 2, name: "Losartan", dose_label: "50 mg" });
    screen = await render();

    await typeInto(screen, "Nombre del medicamento", "Losartan");
    await typeInto(screen, "Dosis o presentación del medicamento", "50 mg");
    await typeInto(screen, "Existencias actuales", "20");
    await typeInto(screen, "Nivel crítico", "5");
    await press(screen, "Guardar medicamento");

    expect(createMedication).toHaveBeenCalledWith({ name: "Losartan", dose_label: "50 mg", stock_quantity: 20, critical_stock_quantity: 5, schedule: ONCE_A_DAY });
    expect(visibleText(screen)).toContain("Losartan");
  });

  it("asks for the name and the dose before saving", async () => {
    getMedications.mockResolvedValue([]);
    screen = await render();

    await press(screen, "Guardar medicamento");

    expect(createMedication).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("Escribe el nombre y la dosis del medicamento.");
  });

  it("rejects quantities that are not whole numbers", async () => {
    getMedications.mockResolvedValue([]);
    screen = await render();

    await typeInto(screen, "Nombre del medicamento", "Losartan");
    await typeInto(screen, "Dosis o presentación del medicamento", "50 mg");
    await typeInto(screen, "Existencias actuales", "muchas");
    await press(screen, "Guardar medicamento");

    expect(createMedication).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("Escribe las existencias en unidades o medias, por ejemplo 30 o 29,5, y el nivel crítico en unidades enteras.");
  });

  it("keeps half-tablet stock when editing a medication", async () => {
    const medication = { id: 8, name: "Losartan", dose_label: "50 mg", stock_quantity: 9.5, critical_stock_quantity: 2 };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue(medication);
    screen = await render();

    await press(screen, "Editar Losartan");
    expect(findInput(screen, "Existencias actuales").props.value).toBe("9,5");
    await press(screen, "Guardar cambios del medicamento");

    expect(updateMedication).toHaveBeenCalledWith(8, expect.objectContaining({ stock_quantity: 9.5, critical_stock_quantity: 2 }));
  });

  it("suggests medications from the CUM catalog while typing and fills the dose", async () => {
    getMedications.mockResolvedValue([]);
    searchCatalog.mockResolvedValue([SUGGESTION]);
    createMedication.mockResolvedValue({ id: 3, name: "Losartan", dose_label: SUGGESTION.dose_label });
    screen = await render();

    await typeInto(screen, "Nombre del medicamento", "losar");
    await waitForCatalog();

    expect(searchCatalog).toHaveBeenCalledWith("losar");
    await press(screen, "Elegir Losartan 50 mg, Tableta recubierta");

    expect(findInput(screen, "Nombre del medicamento").props.value).toBe("Losartan");
    expect(findInput(screen, "Dosis o presentación del medicamento").props.value).toBe("50 mg · Tableta recubierta");
    expect(visibleText(screen)).toContain("Del catálogo INVIMA");

    await press(screen, "Guardar medicamento");

    expect(createMedication).toHaveBeenCalledWith({
      name: "Losartan",
      dose_label: "50 mg · Tableta recubierta",
      stock_quantity: 0,
      critical_stock_quantity: 0,
      catalog_cum: "19965332-2",
      active_ingredient: "Losartan potasico",
      pharmaceutical_form: "Tableta recubierta",
      laboratory: "Memphis Products S.A.",
      schedule: ONCE_A_DAY
    });
  });

  it("does not search the catalog for a single letter", async () => {
    getMedications.mockResolvedValue([]);
    screen = await render();

    await typeInto(screen, "Nombre del medicamento", "l");
    await waitForCatalog();

    expect(searchCatalog).not.toHaveBeenCalled();
  });

  it("lets the user type the medication when the catalog has no match", async () => {
    getMedications.mockResolvedValue([]);
    screen = await render();

    await typeInto(screen, "Nombre del medicamento", "Remedio casero");
    await waitForCatalog();

    expect(visibleText(screen)).toContain("No está en el catálogo. Puedes escribir el nombre y la dosis a mano.");
  });

  it("keeps working when the catalog cannot be reached", async () => {
    getMedications.mockResolvedValue([]);
    searchCatalog.mockRejectedValue(new Error("sin conexión"));
    screen = await render();

    await typeInto(screen, "Nombre del medicamento", "Losartan");
    await waitForCatalog();

    expect(visibleText(screen)).toContain("El catálogo no está disponible ahora. Escribe el nombre y la dosis a mano.");
  });

  it("edits a medication from its card", async () => {
    const medication = { id: 4, name: "Losartan", dose_label: "50 mg" };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue({ ...medication, dose_label: "100 mg" });
    screen = await render();

    await press(screen, "Editar Losartan");
    await typeInto(screen, "Dosis o presentación del medicamento", "100 mg");
    await press(screen, "Guardar cambios del medicamento");

    expect(updateMedication).toHaveBeenCalledWith(4, { name: "Losartan", dose_label: "100 mg", stock_quantity: 0, critical_stock_quantity: 0 });
  });

  it("removes the catalog link when the user unlinks an edited medication", async () => {
    const medication = { id: 4, name: "Losartan", dose_label: "50 mg", catalog_cum: "19965332-2", active_ingredient: "Losartan potasico", pharmaceutical_form: "Tableta recubierta", laboratory: "Memphis" };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue({ ...medication, catalog_cum: null });
    screen = await render();

    await press(screen, "Editar Losartan");
    await press(screen, "Quitar el vínculo con el catálogo");
    await press(screen, "Guardar cambios del medicamento");

    expect(updateMedication).toHaveBeenCalledWith(4, {
      name: "Losartan",
      dose_label: "50 mg",
      stock_quantity: 0,
      critical_stock_quantity: 0,
      catalog_cum: null,
      active_ingredient: null,
      pharmaceutical_form: null,
      laboratory: null
    });
  });

  it("saves an every-8-hours treatment of 7 days with half a tablet", async () => {
    getMedications.mockResolvedValue([]);
    createMedication.mockResolvedValue({ id: 5, name: "Amoxicilina", dose_label: "500 mg" });
    screen = await render();

    await fillNameAndDose(screen);
    await press(screen, "Cada cierto número de horas");
    await press(screen, "Cada 8 horas");
    await typeInto(screen, "Primera toma", "0600");
    expect(visibleText(screen)).toContain("Tomas: 06:00, 14:00, 22:00");
    await press(screen, "Disminuir cantidad por toma");
    await press(screen, "Por días");
    await press(screen, "Indicación: Con comida");
    await press(screen, "Guardar medicamento");

    expect(createMedication).toHaveBeenCalledWith(expect.objectContaining({
      schedule: {
        frequency_type: "every_hours",
        frequency_value: 8,
        times: ["06:00", "14:00", "22:00"],
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        dose_quantity: 0.5,
        start_date: "2026-12-17",
        end_date: "2026-12-23",
        instructions: "Con comida"
      }
    }));
  });

  it("asks for the hour of each dose before saving", async () => {
    getMedications.mockResolvedValue([]);
    screen = await render();

    await fillNameAndDose(screen);
    await press(screen, "Aumentar veces al día");
    await typeInto(screen, "Toma 2", "");
    await press(screen, "Guardar medicamento");

    expect(createMedication).not.toHaveBeenCalled();
    expect(visibleText(screen)).toContain("Escribe la hora de cada toma en formato HH:MM, por ejemplo 08:00.");
  });

  it("shows the regimen on the card and restores it when editing", async () => {
    const medication = { id: 6, name: "Ibuprofeno", dose_label: "400 mg", schedule: { ...ONCE_A_DAY, frequency_type: "as_needed", frequency_value: null, times: [], dose_quantity: 2 } };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue(medication);
    screen = await render();

    expect(visibleText(screen)).toContain("2 unidades, solo cuando lo necesite");
    await press(screen, "Editar Ibuprofeno");
    expect(findButton(screen, "Solo cuando lo necesite").props.accessibilityState).toEqual({ selected: true });
    await press(screen, "Guardar cambios del medicamento");

    expect(updateMedication).toHaveBeenCalledWith(6, expect.objectContaining({ schedule: medication.schedule }));
  });

  it("removes the regimen when the user turns scheduling off", async () => {
    const medication = { id: 7, name: "Losartan", dose_label: "50 mg", schedule: ONCE_A_DAY };
    getMedications.mockResolvedValue([medication]);
    updateMedication.mockResolvedValue({ ...medication, schedule: null });
    screen = await render();

    await press(screen, "Editar Losartan");
    await act(async () => {
      screen.root.findByProps({ accessibilityLabel: "Programar las tomas" }).props.onValueChange(false);
    });
    await press(screen, "Guardar cambios del medicamento");

    expect(updateMedication).toHaveBeenCalledWith(7, expect.objectContaining({ schedule: null }));
  });

  it("deletes a medication only after the user confirms", async () => {
    getMedications.mockResolvedValue([{ id: 4, name: "Losartan", dose_label: "50 mg" }]);
    deleteMedication.mockResolvedValue(undefined);
    screen = await render();

    await press(screen, "Eliminar Losartan");

    expect(deleteMedication).not.toHaveBeenCalled();
    expect(findButton(screen, "Confirmar: Eliminar Losartan")).toBeDefined();

    await press(screen, "Confirmar: Eliminar Losartan");

    expect(deleteMedication).toHaveBeenCalledWith(4);
  });

  it("forgets the pending deletion after a few seconds", async () => {
    getMedications.mockResolvedValue([{ id: 4, name: "Losartan", dose_label: "50 mg" }]);
    screen = await render();

    await press(screen, "Eliminar Losartan");
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(findButton(screen, "Confirmar: Eliminar Losartan")).toBeUndefined();
    expect(findButton(screen, "Eliminar Losartan")).toBeDefined();
  });

  it("shows the API error in Spanish", async () => {
    getMedications.mockRejectedValue(new Error("No hay conexión con MediVoz."));

    screen = await render();

    expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
  });
});
