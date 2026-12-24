import * as SecureStore from "expo-secure-store";

jest.unmock("./deviceToken");
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));

describe("phone token", () => {
  let phone;
  let stored;
  beforeEach(() => {
    stored = null;
    SecureStore.getItemAsync.mockImplementation(async () => stored);
    SecureStore.setItemAsync.mockImplementation(async (_key, value) => { stored = value; });
    SecureStore.deleteItemAsync.mockImplementation(async () => { stored = null; });
    jest.isolateModules(() => {
      jest.doMock("expo-secure-store", () => SecureStore);
      phone = require("./deviceToken");
    });
  });

  it("asks for one token even when several requests start together, and keeps it", async () => {
    const create = jest.fn(async () => "uno");

    await expect(Promise.all([phone.deviceToken(create), phone.deviceToken(create)])).resolves.toEqual(["uno", "uno"]);

    expect(create).toHaveBeenCalledTimes(1);
    expect(stored).toBe("uno");
  });

  it("does not replace a saved token when the phone cannot read it", async () => {
    SecureStore.getItemAsync.mockRejectedValueOnce(new Error("locked"));
    const create = jest.fn();

    await expect(phone.deviceToken(create)).rejects.toThrow("locked");

    expect(create).not.toHaveBeenCalled();
  });

  it("tries again after a failure", async () => {
    await expect(phone.deviceToken(async () => { throw new Error("offline"); })).rejects.toThrow("offline");
    await expect(phone.deviceToken(async () => "dos")).resolves.toBe("dos");
  });

  it("a late rejection of an old token does not delete the new one", async () => {
    await phone.deviceToken(async () => "nueva");

    await phone.forgetDeviceToken("vieja");
    expect(stored).toBe("nueva");

    await phone.forgetDeviceToken("nueva");
    expect(stored).toBeNull();
  });
});
