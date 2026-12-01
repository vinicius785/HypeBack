import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiDelete: vi.fn() }));
vi.mock("@/lib/http-client", () => http);

import { apiCreateFranchiseUnit, apiGetFranchiseCampaignDetail, apiGetFranchiseTeam, apiGetFranchiseChatConversations, apiGetFranchiseChatMessages, apiGetFranchiseFinancial, apiGetFranchiseLink, apiSendFranchiseChatMessage, apiListFranchiseCampaigns, apiListFranchiseUnits, apiRemoveFranchiseUnit } from "./franchise-api";

beforeEach(() => {
  http.apiGet.mockReset();
  http.apiPost.mockReset();
  http.apiDelete.mockReset();
});

describe("franquias: chamadas reais da API (PR 1 e 2)", () => {
  it("vínculo da marca-mãe: papel, número de unidades e se pode criar a primeira unidade", async () => {
    http.apiGet.mockResolvedValue({ role: "franchisor", status: "active", units_count: 3, can_create_units: true });
    const link = await apiGetFranchiseLink();
    expect(http.apiGet).toHaveBeenCalledWith("/franchise/link");
    expect(link).toMatchObject({ role: "franchisor", status: "active", units_count: 3, can_create_units: true });
  });

  it("vínculo da unidade: só o nome da rede, o nome da unidade e desde quando (data sem hora)", async () => {
    http.apiGet.mockResolvedValue({ role: "unit", status: "active", franchisor_name: "Rede Mãe", unit_name: "Unidade Centro", since: "2026-11-30T10:00:00.000Z", can_create_units: false });
    expect(await apiGetFranchiseLink()).toEqual({
      role: "unit",
      status: "active",
      franchisor_name: "Rede Mãe",
      unit_name: "Unidade Centro",
      since: "2026-11-30",
      units_count: undefined,
      can_create_units: false,
    });
  });

  it("sem franquia (ou interruptor desligado no servidor): papel nulo e status sem efeito", async () => {
    http.apiGet.mockResolvedValue({ role: null, status: null, can_create_units: false });
    expect(await apiGetFranchiseLink()).toMatchObject({ role: null, status: "revoked", can_create_units: false });
  });

  it("lista as unidades de 100 em 100 (o máximo da API) e para na página incompleta", async () => {
    const page = (n: number, size: number) => Array.from({ length: size }, (_, i) => ({ id: `u${n}-${i}`, name: `Unidade ${n}-${i}`, city: "Recife", state: "PE", since: "2026-11-30T12:00:00.000Z" }));
    http.apiGet.mockResolvedValueOnce(page(1, 100)).mockResolvedValueOnce(page(2, 3));
    const units = await apiListFranchiseUnits();
    expect(http.apiGet).toHaveBeenNthCalledWith(1, "/franchise/units?page=1&per_page=100");
    expect(http.apiGet).toHaveBeenNthCalledWith(2, "/franchise/units?page=2&per_page=100");
    expect(units).toHaveLength(103);
    expect(units[0]).toEqual({ id: "u1-0", name: "Unidade 1-0", city: "Recife", state: "PE", since: "2026-11-30" });
  });

  it("criar unidade manda nome, cidade, UF e o e-mail do proprietário (nome dele só se informado)", async () => {
    http.apiPost.mockResolvedValue({ id: "uuid-1", name: "Unidade Norte", city: "São Paulo", state: "SP", since: "2026-11-30T12:00:00.000Z", owner: { email: "dono@unidade.com", created_account: true } });
    const created = await apiCreateFranchiseUnit({ name: "Unidade Norte", city: "São Paulo", state: "SP", owner_email: "dono@unidade.com" });
    expect(http.apiPost).toHaveBeenCalledWith("/franchise/units", { name: "Unidade Norte", city: "São Paulo", state: "SP", owner_email: "dono@unidade.com" });
    expect(created).toEqual({ id: "uuid-1", name: "Unidade Norte", city: "São Paulo", state: "SP", since: "2026-11-30" });
    await apiCreateFranchiseUnit({ name: "N", city: "C", state: "SP", owner_email: "a@b.com", owner_name: "Maria Souza" });
    expect(http.apiPost).toHaveBeenLastCalledWith("/franchise/units", expect.objectContaining({ owner_name: "Maria Souza" }));
  });

  it("nome em uso e outros erros da API chegam como estão (409 FRANCHISE_UNIT_NAME_IN_USE)", async () => {
    http.apiPost.mockRejectedValue(Object.assign(new Error("Já existe uma unidade com este nome."), { status: 409, code: "FRANCHISE_UNIT_NAME_IN_USE" }));
    await expect(apiCreateFranchiseUnit({ name: "X", city: "C", state: "SP", owner_email: "a@b.com" })).rejects.toMatchObject({ status: 409, code: "FRANCHISE_UNIT_NAME_IN_USE" });
  });

  it("remover tira a unidade da rede pelo id dela", async () => {
    http.apiDelete.mockResolvedValue({ id: "uuid-1" });
    await apiRemoveFranchiseUnit("uuid 1/2");
    expect(http.apiDelete).toHaveBeenCalledWith("/franchise/units/uuid%201%2F2");
  });
});

describe("franquias: leitura da marca-mãe sobre uma unidade (PR 2)", () => {
  it("campanhas: usa o id da unidade, tira rascunhos e normaliza o status", async () => {
    http.apiGet.mockResolvedValue([
      { id: "c1", title: "A", description: "d", status: "published", updated_at: "2026-11-01", created_at: "2026-10-01", max_influencers: 3 },
      { id: "c2", title: "B", description: "d", status: "draft", updated_at: "2026-11-02", created_at: "2026-10-01", max_influencers: 3 },
      { id: "c3", title: "C", description: "d", status: "completed", updated_at: "2026-11-03", created_at: "2026-10-01", max_influencers: 3 },
    ]);
    const list = await apiListFranchiseCampaigns("uuid 1");
    expect(http.apiGet).toHaveBeenCalledWith("/franchise/units/uuid%201/campaigns?page=1&per_page=100");
    expect(list.map((c) => [c.id, c.status])).toEqual([["c1", "active"], ["c3", "finished"]]);
  });

  it("financeiro: junta saldo, gasto em campanhas e movimentações (entrada/saída pelo sinal)", async () => {
    http.apiGet.mockImplementation(async (path: string) => {
      if (path.endsWith("/balance")) return { balance_cents: 10_000, committed_cents: 2_000, available_cents: 8_000 };
      if (path.includes("/movements")) {
        return {
          next_cursor: null,
          items: [
            { id: "m1", type: "top_up_confirmed", amount_cents: 5_000, description: "Recarga", occurred_at: "2026-11-10", actor: {}, related: {} },
            { id: "m2", type: "payout", amount_cents: -1_500, description: "Pagamento", occurred_at: "2026-11-11", actor: {}, related: { campaign_title: "Verão" } },
          ],
        };
      }
      return { items: [], totals: { committed_cents: 2_000, spent_cents: 7_000, max_budget_cents: 0, campaign_count: 1 }, snapshot_at: "x" };
    });
    const f = await apiGetFranchiseFinancial("u1");
    expect(f).toMatchObject({ balance_cents: 10_000, committed_cents: 2_000, spent_cents: 7_000 });
    expect(f.entries.map((e) => [e.label, e.kind])).toEqual([["Recarga", "Entrada"], ["Verão", "Saída"]]);
  });
});

describe("franquias: detalhe da campanha e equipe da unidade (PR 3)", () => {
  it("detalhe: usa o id da unidade e da campanha, traz as fases e deixa criadores/contratos/métricas vazios", async () => {
    http.apiGet.mockResolvedValue({
      id: "c1",
      title: "Verão",
      description: "d",
      status: "published",
      payment_method: "fixed",
      updated_at: "2026-11-01",
      phases: [{ id: "p1", objective: "Roteiros", publish_date: "2026-12-02", order: 1, contents: [{ type: "instagram", options: [{ type: "reels", quantity: 2 }] }] }],
    });
    const detail = await apiGetFranchiseCampaignDetail("u 1", "c1");
    expect(http.apiGet).toHaveBeenCalledWith("/franchise/units/u%201/campaigns/c1");
    expect(detail).toMatchObject({ id: "c1", status: "active", payment_method: "fixed", participants: [], contracts: [], contents: [] });
    expect(detail?.phases[0]).toMatchObject({ objective: "Roteiros", postDate: "2026-12-02" });
  });

  it("detalhe: campanha que não é da unidade (404) ou rascunho vira null", async () => {
    http.apiGet.mockRejectedValueOnce(Object.assign(new Error("nao"), { status: 404 }));
    expect(await apiGetFranchiseCampaignDetail("u1", "x")).toBeNull();
    http.apiGet.mockResolvedValueOnce({ id: "c2", title: "R", description: "", status: "draft", updated_at: "x" });
    expect(await apiGetFranchiseCampaignDetail("u1", "c2")).toBeNull();
  });

  it("detalhe: outro erro (403, 500) não é engolido", async () => {
    http.apiGet.mockRejectedValueOnce(Object.assign(new Error("sem acesso"), { status: 403 }));
    await expect(apiGetFranchiseCampaignDetail("u1", "c1")).rejects.toThrow("sem acesso");
  });

  it("equipe: nome, e-mail, papel e desde quando (a API não manda id)", async () => {
    http.apiGet.mockResolvedValue([{ name: "Maria", email: "m@x.com", role: "admin", since: "2026-11-01T10:00:00.000Z" }]);
    const team = await apiGetFranchiseTeam("u1");
    expect(http.apiGet).toHaveBeenCalledWith("/franchise/units/u1/members");
    expect(team).toEqual([{ user_id: 1, name: "Maria", email: "m@x.com", role: "admin", created_at: "2026-11-01T10:00:00.000Z" }]);
  });
});

describe("franquias: chat entre a marca-mãe e a unidade (PR 5)", () => {
  const msg = (id: string, mine: boolean, side: "franchisor" | "unit" = "unit") => ({ id, body: `m${id}`, created_at: "2026-11-30T10:00:00Z", sender: { name: "Ana", side, mine } });

  it("marca-mãe: uma conversa por unidade, com não lidas e a última mensagem", async () => {
    http.apiGet.mockImplementation(async (path: string) => (path.includes("/unread") ? { unread: 2 } : [msg("9", false)]));
    const list = await apiGetFranchiseChatConversations({ side: "franchisor", units: [{ id: "u1", name: "Centro", city: "Recife", state: "PE" }] });
    expect(http.apiGet).toHaveBeenCalledWith("/franchise/units/u1/chat/unread");
    expect(list).toEqual([{ id: "u1", title: "Centro", subtitle: "Recife/PE", unread: 2, last_message: { body: "m9", created_at: "2026-11-30T10:00:00Z", mine: false } }]);
  });

  it("unidade: uma conversa só, com a rede, nas rotas da própria unidade; sem permissão a conversa fica sem dados em vez de quebrar", async () => {
    http.apiGet.mockRejectedValue(new Error("403"));
    const list = await apiGetFranchiseChatConversations({ side: "unit", units: [], franchisorName: "Rede Mãe" });
    expect(list).toEqual([{ id: "rede", title: "Rede Mãe", subtitle: "Marca-mãe", unread: 0, last_message: null }]);
  });

  it("mensagens: converte o formato e marca como lidas as dos outros uma vez só", async () => {
    http.apiGet.mockResolvedValue([msg("1", true), msg("2", false, "franchisor")]);
    http.apiPost.mockResolvedValue({ read: true });
    const list = await apiGetFranchiseChatMessages("unit", "rede");
    expect(list.map((m) => [m.id, m.from, m.sender_name])).toEqual([["1", "unit", "Ana"], ["2", "franchisor", "Ana"]]);
    await apiGetFranchiseChatMessages("unit", "rede");
    expect(http.apiPost).toHaveBeenCalledTimes(1);
    expect(http.apiPost).toHaveBeenCalledWith("/franchise/chat/read", {});
  });

  it("enviar: texto aparado e client_id para não duplicar no reenvio", async () => {
    http.apiPost.mockResolvedValue(msg("5", true));
    const sent = await apiSendFranchiseChatMessage("franchisor", "u1", "  Oi  ");
    expect(http.apiPost).toHaveBeenCalledWith("/franchise/units/u1/chat", { body: "Oi", client_id: expect.any(String) });
    expect(sent.id).toBe("5");
  });
});
