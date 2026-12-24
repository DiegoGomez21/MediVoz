import { getCatalogStatus, searchCatalog, updateCatalog } from "./catalogService";

describe("catalogService", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("searches the catalog without putting the query in the URL", async () => {
    const suggestions = [{ cum: "19965332-2", name: "Losartan" }];
    global.fetch.mockResolvedValue({ ok: true, json: async () => suggestions });

    await expect(searchCatalog("losar")).resolves.toEqual(suggestions);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/catalog/search", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
      body: JSON.stringify({ query: "losar", limit: 5 })
    }));
  });

  it("reads the catalog status", async () => {
    const status = { total: 1525, source: "bundled", updated_at: "2026-11-09T21:00:00Z" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => status });

    await expect(getCatalogStatus()).resolves.toEqual(status);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/catalog/status", expect.anything());
  });

  it("asks the API to update the catalog from the official source", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ total: 1600, source: "official" }) });

    await updateCatalog();

    expect(global.fetch.mock.calls[0][0]).toBe("http://10.0.2.2:8000/catalog/update");
    expect(global.fetch.mock.calls[0][1].method).toBe("POST");
  });
});
