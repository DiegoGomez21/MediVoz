import React from "react";
import { act, create } from "react-test-renderer";

import { markOnline, setPending } from "../api/offline";
import * as offline from "../api/offline";
import { OfflineNotice } from "./OfflineNotice";

describe("OfflineNotice", () => {
  afterEach(() => {
    setPending(0);
    markOnline();
  });

  it("says since when, with a single full stop", async () => {
    jest.spyOn(offline, "useOffline").mockReturnValue({ savedAt: new Date().setHours(18, 58, 0, 0), pending: 0 });
    let tree;
    await act(async () => {
      tree = create(<OfflineNotice />);
    });

    expect(JSON.stringify(tree.toJSON())).toMatch(/a las 6:58\sp\.\sm\."/);
    jest.restoreAllMocks();
    await act(async () => tree.unmount());
  });

  it("only appears when something waits, with the count", async () => {
    let tree;
    await act(async () => {
      tree = create(<OfflineNotice />);
    });
    expect(tree.toJSON()).toBeNull();

    await act(async () => setPending(2));
    expect(JSON.stringify(tree.toJSON())).toContain("Falta enviar 2 registros. MediVoz lo hará solo al volver el internet.");
    await act(async () => tree.unmount());
  });
});
