/**
 * Contrato HTTP do chat do grupo da campanha (escopo workspace): as mensagens vão para `/messages`, não para `/posts`.
 *
 * Diferente do escopo admin, aqui o header `Workspace-Id` é obrigatório — sem
 * ele o backend rejeita a requisição.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/utils/api", () => ({
  getApiUrl: (path: string) => `https://api.test/api/backoffice${path}`,
  getAuthToken: () => "token-123",
  getWorkspaceId: () => "workspace-9",
  getUploadUrl: (p: string) => p,
}));

import {
  createCampaignGroupPost,
  listCampaignGroupPosts,
  uploadCampaignGroupAttachment,
} from "./campaign-groups";

function jsonResponse(body: unknown, init: { ok?: boolean; status?: number } = {}) {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => body,
  } as unknown as Response;
}

function lastCall() {
  const mock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
  const [url, init] = mock.mock.calls.at(-1) as [string, RequestInit];
  return { url, init };
}

const page = {
  data: [
    {
      id: "msg-1",
      text: "Bem-vindos!",
      created_at: "2026-08-27T12:00:00.000Z",
      image_url: null,
      attachments: null,
      author: { id: "9", name: "Equipe Hype" },
    },
  ],
  meta: { next_cursor: null, has_more: false },
};

describe("listCampaignGroupPosts", () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse(page),
    ) as unknown as typeof fetch;
  });
  afterEach(() => vi.restoreAllMocks());

  it("monta a URL com paginação e envia Workspace-Id", async () => {
    const result = await listCampaignGroupPosts("camp-1", "group-abc", {
      per_page: 5,
    });

    const { url, init } = lastCall();
    expect(url).toBe(
      "https://api.test/api/backoffice/campaigns/camp-1/community-groups/group-abc/messages?limit=5",
    );
    expect((init.headers as Record<string, string>)["Workspace-Id"]).toBe(
      "workspace-9",
    );
    expect(result.data).toEqual([
      { id: "msg-1", content: "Bem-vindos!", image_url: null, attachments: [], origin: "app", created_at: "2026-08-27T12:00:00.000Z", author_name: "Equipe Hype", author_id: "9" },
    ]);
  });

  it("pede a página mais antiga com o cursor e devolve o próximo cursor", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({ data: [], meta: { next_cursor: "abc2", has_more: true } }),
    ) as unknown as typeof fetch;
    const result = await listCampaignGroupPosts("camp-1", "group-abc", { per_page: 40, cursor: "abc1" });
    expect(lastCall().url).toBe(
      "https://api.test/api/backoffice/campaigns/camp-1/community-groups/group-abc/messages?limit=40&cursor=abc1",
    );
    expect(result.meta).toEqual({ next_cursor: "abc2", has_more: true });
  });

  it("escapa o id do grupo na URL", async () => {
    await listCampaignGroupPosts("camp-1", "group/abc", {
      per_page: 5,
    });

    expect(lastCall().url).toContain("/community-groups/group%2Fabc/messages");
  });

  it("propaga a mensagem de erro do backend", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse(
        { message: "Grupo não vinculado à campanha" },
        { ok: false, status: 404 },
      ),
    ) as unknown as typeof fetch;

    await expect(
      listCampaignGroupPosts("camp-1", "group-abc", { per_page: 5 }),
    ).rejects.toMatchObject({
      message: "Grupo não vinculado à campanha",
      status: 404,
    });
  });
});

describe("createCampaignGroupPost", () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({ data: { id: "post-1" } }),
    ) as unknown as typeof fetch;
  });
  afterEach(() => vi.restoreAllMocks());

  it("manda a mensagem para o chat (text), sem client_request_id", async () => {
    await createCampaignGroupPost("camp-1", "group-abc", "Aviso da campanha");

    const { url, init } = lastCall();
    expect(url).toBe(
      "https://api.test/api/backoffice/campaigns/camp-1/community-groups/group-abc/messages",
    );
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({ text: "Aviso da campanha" });
  });
});

describe("anexos nas publicações do grupo", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sobe o arquivo em multipart (campo `file`) sem Content-Type manual e devolve a url", async () => {
    const upload = { url: "https://cdn.test/community/documents/1/a.pdf", name: "a.pdf", size: 3 };
    globalThis.fetch = vi.fn(async () => jsonResponse({ data: upload })) as unknown as typeof fetch;
    const file = new File(["abc"], "a.pdf", { type: "application/pdf" });

    const result = await uploadCampaignGroupAttachment("camp-1", "group-abc", file);

    const { url, init } = lastCall();
    expect(url).toBe("https://api.test/api/backoffice/campaigns/camp-1/community-groups/group-abc/posts/attachments");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["Workspace-Id"]).toBe("workspace-9");
    expect(headers["Content-Type"]).toBeUndefined();
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
    expect(result).toEqual(upload);
  });

  it("a publicação leva `image_url` e `attachments` (lista de URLs) só quando há anexos", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({})) as unknown as typeof fetch;
    await createCampaignGroupPost("camp-1", "group-abc", "oi");
    const plain = JSON.parse(String(lastCall().init.body));
    expect(plain).not.toHaveProperty("attachments");
    expect(plain).not.toHaveProperty("image_url");

    await createCampaignGroupPost("camp-1", "group-abc", "", { imageUrl: "https://cdn.test/a.png", attachments: ["https://cdn.test/a.pdf"] });
    expect(JSON.parse(String(lastCall().init.body))).toEqual({
      image_url: "https://cdn.test/a.png",
      attachments: ["https://cdn.test/a.pdf"],
    });
  });

  it("na listagem, `attachments` sempre vira lista de URLs (aceita objeto com url e campo nulo)", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        data: [
          { id: "1", text: "a", created_at: "2026-11-09T12:00:00Z", author: { id: "1", name: "A" }, attachments: [{ url: "https://cdn.test/a.pdf", name: "a.pdf" }] },
          { id: "2", text: "b", created_at: "2026-11-09T12:00:00Z", author: { id: "1", name: "A" }, attachments: ["https://cdn.test/b.pdf"], image_url: "https://cdn.test/b.png" },
          { id: "3", text: null, created_at: "2026-11-09T12:00:00Z", author: { id: "1", name: "A" }, attachments: null },
        ],
        meta: { next_cursor: null, has_more: false },
      }),
    ) as unknown as typeof fetch;
    const result = await listCampaignGroupPosts("camp-1", "group-abc", { per_page: 5 });
    expect(result.data.map((p) => p.attachments)).toEqual([["https://cdn.test/a.pdf"], ["https://cdn.test/b.pdf"], []]);
    expect(result.data[1].image_url).toBe("https://cdn.test/b.png");
    expect(result.data[2].content).toBe("");
  });
});
