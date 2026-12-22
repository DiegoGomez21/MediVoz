import React from "react";
import { act, create } from "react-test-renderer";

import { press } from "../testUtils";
import { TimeField } from "./TimeField";

async function change(value, button) {
  const onChange = jest.fn();
  let screen;
  await act(async () => {
    screen = create(<TimeField label="Primera toma" onChange={onChange} value={value} />);
  });
  await press(screen, `${button}, primera toma`);
  return onChange.mock.calls[0][0];
}

it("moves the hour with buttons and never leaves the day", async () => {
  expect(await change("08:07", "Una hora después")).toBe("09:07");
  expect(await change("23:30", "Una hora después")).toBe("00:30");
  expect(await change("00:00", "Cinco minutos antes")).toBe("23:55");
});

it("rounds to five minutes from an odd hour", async () => {
  expect(await change("08:07", "Cinco minutos después")).toBe("08:10");
  expect(await change("08:07", "Cinco minutos antes")).toBe("08:05");
});
