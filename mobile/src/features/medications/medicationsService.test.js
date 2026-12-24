import { createMedication, deleteMedication, getMedications, updateMedication } from "./medicationsService";

describe("medicationsService", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("retrieves the medication list from the API", async () => {
    const medications = [{ id: 1, name: "Metformina", dose_label: "500 mg" }];
    global.fetch.mockResolvedValue({ ok: true, json: async () => medications });

    await expect(getMedications()).resolves.toEqual(medications);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/medications", expect.anything());
  });

  it("sends a new medication as JSON", async () => {
    const medication = { id: 2, name: "Losartan", dose_label: "50 mg" };
    global.fetch.mockResolvedValue({ ok: true, json: async () => medication });

    await expect(createMedication({ name: "Losartan", dose_label: "50 mg" })).resolves.toEqual(medication);
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/medications", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "Losartan", dose_label: "50 mg" })
    }));
  });

  it("updates a medication with JSON", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 4, name: "Losartan", dose_label: "100 mg" }) });

    await updateMedication(4, { name: "Losartan", dose_label: "100 mg" });

    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/medications/4", expect.objectContaining({
      method: "PATCH",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
      body: JSON.stringify({ name: "Losartan", dose_label: "100 mg" })
    }));
  });

  it("deletes a medication", async () => {
    global.fetch.mockResolvedValue({ ok: true });

    await expect(deleteMedication(4)).resolves.toBeUndefined();
    expect(global.fetch).toHaveBeenCalledWith("http://10.0.2.2:8000/medications/4", expect.objectContaining({ method: "DELETE" }));
  });
});
