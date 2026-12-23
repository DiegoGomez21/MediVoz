import React from "react";
import { act, create } from "react-test-renderer";

import { formatTime } from "../../utils/format";
import { findButton, findInput, press, typeInto, visibleText } from "../../testUtils";

import { searchCatalog } from "../catalog/catalogService";
import { getReminders, updateReminder } from "../reminders/remindersService";
import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";
import { MedicationsScreen } from "./MedicationsScreen";

jest.mock("./medicationsService", () => ({
  createMedication: jest.fn(),
  deleteMedication: jest.fn(),
  getMedications: jest.fn(),
  updateMedication: jest.fn()
}));
jest.mock("../reminders/remindersService", () => ({ getReminders: jest.fn(), updateReminder: jest.fn() }));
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

// Pauta por defecto de una medicina nueva: una vez al día a las 8, desde hoy y sin fecha final.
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

const losartan = { id: 4, name: "Losartan", dose_label: "50 mg", stock_quantity: 12, critical_stock_quantity: 3, days_of_supply: null, is_stock_low: false, schedule: null };
const everyMorning = { id: 40, medication_id: 4, time_of_day: "08:00", is_active: true, days_of_week: [1, 2, 3, 4, 5, 6, 7], dose_quantity: 1, instructions: null };

async function fillNameAndDose(screen) {
  await typeInto(screen, "Nombre de la medicina", "Amoxicilina");
  await typeInto(screen, "Dosis de la medicina", "500 mg");
}

async function render(props) {
  let screen;
  await act(async () => {
    screen = create(<MedicationsScreen {...props} />);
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
    getMedications.mockResolvedValue([losartan]);
    getReminders.mockResolvedValue([everyMorning]);
    createMedication.mockImplementation((values) => Promise.resolve({ id: 9, ...values }));
    updateMedication.mockImplementation((id, values) => Promise.resolve({ ...losartan, ...values }));
  });

  afterEach(() => {
    act(() => screen?.unmount());
    jest.useRealTimers();
  });

  describe("the list", () => {
    it("shows each medicine with its moment of the day and what is left", async () => {
      screen = await render();

      expect(visibleText(screen)).toEqual(expect.arrayContaining(["Losartan", "50 mg", "Mañana", "Quedan 12 unidades"]));
    });

    it("invites to add the first one when there are none", async () => {
      getMedications.mockResolvedValue([]);
      getReminders.mockResolvedValue([]);
      screen = await render();

      await press(screen, "Agregar una medicina");

      expect(visibleText(screen)).toContain("¿Qué medicina es?");
    });

    it("shows the API error in Spanish", async () => {
      getMedications.mockRejectedValue(new Error("No hay conexión con MediVoz."));

      screen = await render();

      expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
      expect(findButton(screen, "Reintentar")).toBeDefined();
    });
  });

  describe("adding a medicine in three steps", () => {
    it("saves the name, the moments and the quantity", async () => {
      const onExit = jest.fn();
      screen = await render({ initialView: "new", onExit });

      await fillNameAndDose(screen);
      await press(screen, "Seguir");
      expect(visibleText(screen)).toContain("¿Cuándo la tomas?");
      await press(screen, "Noche");
      await press(screen, "Seguir");
      await typeInto(screen, "Cuántas tienes", "20");
      await press(screen, "Guardar medicina");

      expect(createMedication).toHaveBeenCalledWith({
        name: "Amoxicilina",
        dose_label: "500 mg",
        stock_quantity: 20,
        critical_stock_quantity: 5,
        schedule: { ...ONCE_A_DAY, frequency_value: 2, times: ["08:00", "20:00"] }
      });
      expect(onExit).toHaveBeenCalled();
    });

    it("saves a medicine without its dose, with the form the person chose", async () => {
      screen = await render({ initialView: "new" });
      await typeInto(screen, "Nombre de la medicina", "Flucetamol");
      await press(screen, "Jarabe");
      await press(screen, "Seguir");
      await press(screen, "Seguir");
      await typeInto(screen, "Cuántas tienes", "1");
      await press(screen, "Guardar medicina");

      expect(createMedication).toHaveBeenCalledWith(expect.objectContaining({ name: "Flucetamol", dose_label: "Jarabe", pharmaceutical_form: "Jarabe" }));
    });

    it("does not go on without what each step needs", async () => {
      screen = await render({ initialView: "new" });

      await press(screen, "Seguir");
      expect(visibleText(screen)).toContain("Escribe el nombre de la medicina.");

      await fillNameAndDose(screen);
      await press(screen, "Seguir");
      await press(screen, "Mañana");
      await press(screen, "Seguir");
      expect(visibleText(screen)).toContain("Elige al menos un momento del día.");

      await press(screen, "Tarde");
      await press(screen, "Seguir");
      await press(screen, "Guardar medicina");
      expect(visibleText(screen)).toContain("Escribe cuántas tienes, por ejemplo 30 o 29,5. Si no tienes, escribe 0.");
      expect(createMedication).not.toHaveBeenCalled();
    });

    it("goes back one step at a time keeping what was written", async () => {
      screen = await render({ initialView: "new" });
      await fillNameAndDose(screen);
      await press(screen, "Seguir");

      await press(screen, "Volver");

      expect(findInput(screen, "Nombre de la medicina").props.value).toBe("Amoxicilina");
    });

    it("saves an every-8-hours treatment of 7 days with half a tablet", async () => {
      screen = await render({ initialView: "new" });
      await fillNameAndDose(screen);
      await press(screen, "Seguir");
      await press(screen, "Otra hora o cada cierto tiempo");
      await press(screen, "Cada cierto número de horas");
      await press(screen, "Cada 8 horas");
      await press(screen, "Una hora antes, primera toma");
      await press(screen, "Una hora antes, primera toma");
      expect(visibleText(screen)).toContain(`Tomas: ${["06:00", "14:00", "22:00"].map(formatTime).join(", ")}`);
      await press(screen, "Disminuir cuánto en cada toma");
      await press(screen, "Por días");
      await press(screen, "Indicación: Con comida");
      await press(screen, "Seguir");
      await typeInto(screen, "Cuántas tienes", "0");
      await press(screen, "Guardar medicina");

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

    it("keeps the form with the reason when it could not be saved", async () => {
      createMedication.mockRejectedValue(new Error("No hay conexión con MediVoz."));
      screen = await render({ initialView: "new" });
      await fillNameAndDose(screen);
      await press(screen, "Seguir");
      await press(screen, "Seguir");
      await typeInto(screen, "Cuántas tienes", "20");
      await press(screen, "Guardar medicina");

      expect(visibleText(screen)).toContain("No hay conexión con MediVoz.");
      expect(findInput(screen, "Cuántas tienes").props.value).toBe("20");
    });
  });

  describe("the official list", () => {
    it("suggests medicines while typing and fills the dose", async () => {
      searchCatalog.mockResolvedValue([SUGGESTION]);
      screen = await render({ initialView: "new" });

      await typeInto(screen, "Nombre de la medicina", "losar");
      await waitForCatalog();
      expect(searchCatalog).toHaveBeenCalledWith("losar");
      await press(screen, "Elegir Losartan 50 mg, Tableta recubierta");

      expect(findInput(screen, "Nombre de la medicina").props.value).toBe("Losartan");
      expect(findInput(screen, "Dosis de la medicina").props.value).toBe("50 mg · Tableta recubierta");
      await press(screen, "Seguir");
      expect(visibleText(screen)).toContain("1 tableta");
      await press(screen, "Seguir");
      await typeInto(screen, "Cuántas tienes", "30");
      await press(screen, "Guardar medicina");

      expect(createMedication).toHaveBeenCalledWith(expect.objectContaining({
        catalog_cum: "19965332-2",
        active_ingredient: "Losartan potasico",
        pharmaceutical_form: "Tableta recubierta",
        laboratory: "Memphis Products S.A."
      }));
    });

    it("does not search for a single letter", async () => {
      screen = await render({ initialView: "new" });

      await typeInto(screen, "Nombre de la medicina", "l");
      await waitForCatalog();

      expect(searchCatalog).not.toHaveBeenCalled();
    });

    it("lets the person type when there is no match or no connection", async () => {
      screen = await render({ initialView: "new" });

      await typeInto(screen, "Nombre de la medicina", "Remedio casero");
      await waitForCatalog();
      expect(visibleText(screen)).toContain("No la encontramos. Puedes escribir el nombre y la dosis a mano.");

      searchCatalog.mockRejectedValue(new Error("sin conexión"));
      await typeInto(screen, "Nombre de la medicina", "Losartan");
      await waitForCatalog();
      expect(visibleText(screen)).toContain("La lista no está disponible ahora. Escribe el nombre y la dosis a mano.");
    });
  });

  describe("one medicine", () => {
    it("adds what was bought to what is left", async () => {
      screen = await render({ initialView: 4 });

      await press(screen, "Ya compré más");
      await press(screen, "Guardar la compra");

      expect(updateMedication).toHaveBeenCalledWith(4, { stock_quantity: 42 });
      expect(findButton(screen, "Ya compré más")).toBeDefined();
    });

    it("pauses the alerts", async () => {
      screen = await render({ initialView: 4 });
      getReminders.mockResolvedValue([{ ...everyMorning, is_active: false }]);

      await press(screen, "Pausar los avisos");

      expect(updateReminder).toHaveBeenCalledWith(40, { is_active: false });
      expect(findButton(screen, "Reanudar los avisos")).toBeDefined();
    });

    it("deletes only after confirming, and forgets the question after a few seconds", async () => {
      deleteMedication.mockResolvedValue(undefined);
      screen = await render({ initialView: 4 });

      await press(screen, "Eliminar Losartan");
      expect(deleteMedication).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(findButton(screen, "Confirmar: Eliminar Losartan")).toBeUndefined();

      await press(screen, "Eliminar Losartan");
      getMedications.mockResolvedValue([]);
      await press(screen, "Confirmar: Eliminar Losartan");
      expect(deleteMedication).toHaveBeenCalledWith(4);
    });
  });

  describe("changing a medicine", () => {
    async function edit(medication) {
      getMedications.mockResolvedValue([medication]);
      screen = await render({ initialView: medication.id });
      await press(screen, `Cambiar ${medication.name}`);
    }

    it("keeps half tablets and does not touch the hours that did not change", async () => {
      // Enviar la pauta volvería a encender las alarmas en pausa.
      await edit({ ...losartan, stock_quantity: 9.5, schedule: ONCE_A_DAY });
      expect(findInput(screen, "Cuántas tienes").props.value).toBe("9,5");

      await typeInto(screen, "Dosis de la medicina", "100 mg");
      await press(screen, "Guardar cambios");

      expect(updateMedication).toHaveBeenCalledWith(4, { name: "Losartan", dose_label: "100 mg", stock_quantity: 9.5, critical_stock_quantity: 3 });
      expect(findButton(screen, "Cambiar Losartan")).toBeDefined();
    });

    it("sends the regimen when it changed", async () => {
      await edit({ ...losartan, schedule: ONCE_A_DAY });

      await press(screen, "Solo cuando la necesite");
      await press(screen, "Guardar cambios");

      expect(updateMedication).toHaveBeenCalledWith(4, expect.objectContaining({ schedule: expect.objectContaining({ frequency_type: "as_needed", times: [] }) }));
    });

    it("removes the regimen when the alerts are turned off", async () => {
      await edit({ ...losartan, schedule: ONCE_A_DAY });

      await act(async () => {
        screen.root.findByProps({ accessibilityLabel: "Avisarme cada toma" }).props.onValueChange(false);
      });
      await press(screen, "Guardar cambios");

      expect(updateMedication).toHaveBeenCalledWith(4, expect.objectContaining({ schedule: null }));
    });

    it("removes the link to the official list", async () => {
      await edit({ ...losartan, catalog_cum: "19965332-2", active_ingredient: "Losartan potasico", pharmaceutical_form: "Tableta recubierta", laboratory: "Memphis" });

      await press(screen, "Quitar los datos del INVIMA");
      await press(screen, "Guardar cambios");

      expect(updateMedication).toHaveBeenCalledWith(4, expect.objectContaining({ catalog_cum: null, active_ingredient: null, pharmaceutical_form: "Tableta", laboratory: null }));
    });

    it("rejects quantities that are not numbers", async () => {
      await edit(losartan);

      await typeInto(screen, "Cuántas tienes", "muchas");
      await press(screen, "Guardar cambios");

      expect(updateMedication).not.toHaveBeenCalled();
    });
  });
});
