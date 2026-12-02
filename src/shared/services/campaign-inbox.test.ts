import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/utils/api", () => ({
  getApiUrl: (path: string) => `https://api.test/api/backoffice${path}`,
  getAuthToken: () => "token-1",
  getWorkspaceId: () => "ws-1",
}));

import { getCampaignInboxUnread, inboxToConversation, isCampaignInboxUnavailable, listCampaignInbox, mapInboxItem } from "./campaign-inbox";

const raw = {
  campaign_user_id: 55,
  campaign: { id: "c-1", title: "Verão 2027" },
  creator: { id: 70, name: "Ana", username: "ana", avatar: null },
  last_message: { id: "m1", body: "Oi, mandei o roteiro", has_attachments: true, sender_id: 70, from_creator: true, created_at: "2026-12-01T12:00:00.000Z" },
  unread: 2,
  messages_count: 9,
};
const res = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;
const last = () => (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [string, RequestInit];

beforeEach(() => {
  globalThis.fetch = vi.fn(async () => res(200, { data: [raw], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } })) as unknown as typeof fetch;
});
afterEach(() => vi.restoreAllMocks());

describe("caixa única de conversas", () => {
  it("lista com paginação e filtros, e devolve a página e o total", async () => {
    const page = await listCampaignInbox({ page: 2, perPage: 500, unreadOnly: true, campaignId: "c-1", q: "  ana " });
    const [url, init] = last();
    expect(url).toBe("https://api.test/api/backoffice/campaign-inbox?page=2&per_page=100&unread_only=true&campaign_id=c-1&q=ana");
    expect((init.headers as Record<string, string>)["Workspace-Id"]).toBe("ws-1");
    expect(page).toMatchObject({ page: 1, totalPages: 1, total: 1 });
    expect(page.items[0]).toMatchObject({ campaign_user_id: 55, unread: 2, messages_count: 9 });
  });

  it("404 e 403 viram 'indisponível' (a aba volta à lista de antes), outros erros seguem como erro", async () => {
    for (const status of [404, 403]) {
      globalThis.fetch = vi.fn(async () => res(status, { message: "x" })) as unknown as typeof fetch;
      await expect(listCampaignInbox()).rejects.toSatisfy(isCampaignInboxUnavailable);
      await expect(getCampaignInboxUnread()).rejects.toSatisfy(isCampaignInboxUnavailable);
    }
    globalThis.fetch = vi.fn(async () => res(500, { message: "Falha" })) as unknown as typeof fetch;
    await expect(listCampaignInbox()).rejects.not.toSatisfy(isCampaignInboxUnavailable);
  });

  it("lê o selo de não lidas", async () => {
    globalThis.fetch = vi.fn(async () => res(200, { data: { total_unread: 7, conversations_with_unread: 3 } })) as unknown as typeof fetch;
    expect(await getCampaignInboxUnread()).toEqual({ total_unread: 7, conversations_with_unread: 3 });
    expect(last()[0]).toBe("https://api.test/api/backoffice/campaign-inbox/unread");
  });

  it("vira a conversa da aba Criadores: id campanha:criador, prévia e 'Você:' quando a última foi da marca", () => {
    const fromCreator = inboxToConversation(mapInboxItem(raw));
    expect(fromCreator).toMatchObject({ id: "c-1:70", campaignId: "c-1", influencerId: "70", name: "Ana", campaign: "Verão 2027", unread: 2, preview: "Oi, mandei o roteiro" });
    const mine = inboxToConversation(mapInboxItem({ ...raw, last_message: { ...raw.last_message, from_creator: false, body: "", has_attachments: true } }));
    expect(mine.preview).toBe("Você: Anexo");
  });
});
