import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getMovements } from "./balance-movements";

const WS = "9c025694-7801-40c4-8ced-5729b6241b82";

beforeEach(() => {
  vi.stubEnv("VITE_SERVER_URL", "http://api.test");
  localStorage.setItem("token", "t");
  localStorage.setItem("workspaceId", WS);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe("getMovements", () => {
  it("manda campaign_id quando há filtro por campanha", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { items: [], next_cursor: null } }) });
    vi.stubGlobal("fetch", fetchMock);
    await getMovements(WS, { campaign_id: "abc-123" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("campaign_id=abc-123");
  });

  it("403 vira erro com status (e não é silenciado)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: "Sem permissão" }) }));
    await expect(getMovements(WS)).rejects.toMatchObject({ message: "Sem permissão", status: 403 });
  });

  it("404 (campanha de outro workspace) vira lista vazia", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
    const result = await getMovements(WS, { campaign_id: "outra" });
    expect(result.items).toEqual([]);
  });
});
