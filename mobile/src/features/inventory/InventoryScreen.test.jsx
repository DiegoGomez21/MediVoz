import React from "react";
import { act, create } from "react-test-renderer";

import { getMedications } from "../medications/medicationsService";
import { InventoryScreen } from "./InventoryScreen";

jest.mock("../medications/medicationsService", () => ({ getMedications: jest.fn() }));

test("shows low stock alert and medication quantities", async () => {
  getMedications.mockResolvedValue([
    { id: 1, name: "Metformina", dose_label: "500 mg", stock_quantity: 2, critical_stock_quantity: 3, is_stock_low: true },
    { id: 2, name: "Losartan", dose_label: "50 mg", stock_quantity: 12, critical_stock_quantity: 3, is_stock_low: false }
  ]);
  let screen;
  await act(async () => { screen = create(<InventoryScreen />); });
  const text = screen.root.findAllByType("Text").map((node) => node.props.children);
  expect(text).toContain("1 medicamento con stock bajo");
  expect(text).toContain("2 unidades disponibles");
  expect(text).toContain("12 unidades disponibles");
});
