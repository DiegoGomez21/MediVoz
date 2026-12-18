import React from "react";
import { act, create } from "react-test-renderer";

import { press, visibleText } from "../../testUtils";

import { getMedications, updateMedication } from "../medications/medicationsService";
import { InventoryScreen } from "./InventoryScreen";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn(), updateMedication: jest.fn() }));

const metformina = { id: 1, name: "Metformina", dose_label: "500 mg", stock_quantity: 2, critical_stock_quantity: 3, is_stock_low: true, days_of_supply: 1 };
const losartan = { id: 2, name: "Losartan", dose_label: "50 mg", stock_quantity: 12, critical_stock_quantity: 1, is_stock_low: false, days_of_supply: null };

async function render() {
  let screen;
  await act(async () => {
    screen = create(<InventoryScreen />);
  });
  return screen;
}

describe("InventoryScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getMedications.mockResolvedValue([losartan, metformina]);
  });

  it("shows low stock alert and medication quantities", async () => {
    const screen = await render();
    const text = visibleText(screen);

    expect(text).toContain("1 medicamento con stock bajo");
    expect(text).toContain("2 unidades disponibles");
    expect(text).toContain("12 unidades disponibles");
    expect(text).toContain("Nivel crítico: 1 unidad");
  });

  it("lists first the medications that are running out", async () => {
    const screen = await render();
    const text = visibleText(screen);

    expect(text.indexOf("Metformina")).toBeLessThan(text.indexOf("Losartan"));
  });

  it("estimates how long the stock lasts when there are reminders", async () => {
    const screen = await render();
    const text = visibleText(screen);

    expect(text).toContain("Alcanza para 1 día.");
    expect(text.filter((item) => typeof item === "string" && item.startsWith("Alcanza para"))).toHaveLength(1);
  });

  it("adds the received units to the stock", async () => {
    updateMedication.mockResolvedValue({ ...metformina, stock_quantity: 42, is_stock_low: false });
    const screen = await render();

    await press(screen, "Reabastecer Metformina");
    await press(screen, "Aumentar unidades que recibiste");
    await press(screen, "Agregar 40 unidades a Metformina");

    expect(updateMedication).toHaveBeenCalledWith(1, { stock_quantity: 42 });
    expect(visibleText(screen)).toContain("42 unidades disponibles");
    expect(visibleText(screen)).not.toContain("1 medicamento con stock bajo");
  });

  it("invites to register a medication when the inventory is empty", async () => {
    getMedications.mockResolvedValue([]);

    const screen = await render();

    expect(visibleText(screen)).toContain("Registra un medicamento para llevar su inventario.");
  });
});
