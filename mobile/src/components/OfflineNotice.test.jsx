import React from "react";
import { act, create } from "react-test-renderer";

import { markOnline, setPending } from "../api/offline";
import { OfflineNotice } from "./OfflineNotice";

describe("OfflineNotice", () => {
  afterEach(() => {
    setPending(0);
    markOnline();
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
