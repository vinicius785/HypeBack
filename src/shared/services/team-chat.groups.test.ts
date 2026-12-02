import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/utils/api", () => ({
  getApiUrl: (path: string) => `https://api.test/api/backoffice${path}`,
  getAuthToken: () => "token-1",
  getWorkspaceId: () => "ws-1",
}));

import {
  addTeamChatGroupMembers,
  createTeamChatGroup,
  groupErrorText,
  listTeamChatGroups,
  mapConversation,
  removeTeamChatGroupMember,
  renameTeamChatGroup,
  setTeamChatGroupArchived,
} from "./team-chat";

const group = { id: "g1", kind: "group", title: "Lançamento", peer: null, group: { name: "Lançamento", archived: false, archived_at: null, created_by: 10, members_count: 3, is_member: true }, last_message: null, unread: 2, peer_last_read_message_id: null };
const ok = (data: unknown, status = 200) => ({ ok: true, status, json: async () => ({ data }) }) as unknown as Response;
const last = () => {
  const [url, init] = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [string, RequestInit];
  return { url, init, body: init.body ? JSON.parse(String(init.body)) : undefined };
};

beforeEach(() => {
  globalThis.fetch = vi.fn(async () => ok(group)) as unknown as typeof fetch;
});
afterEach(() => vi.restoreAllMocks());

describe("canais com nome do chat da equipe", () => {
  it("mapeia o canal com nome (kind group) e os dados do grupo", () => {
    const c = mapConversation(group);
    expect(c.kind).toBe("group");
    expect(c.title).toBe("Lançamento");
    expect(c.group).toEqual({ name: "Lançamento", archived: false, archived_at: null, created_by: 10, members_count: 3, is_member: true });
    expect(mapConversation({ ...group, kind: "direct", peer: { user_id: 5, name: "Ana" }, group: null }).group).toBeNull();
  });

  it("cria com nome aparado e as pessoas escolhidas", async () => {
    await createTeamChatGroup({ name: "  Lançamento  ", member_ids: [4, 7] });
    const { url, init, body } = last();
    expect(url).toBe("https://api.test/api/backoffice/team-chat/groups");
    expect(init.method).toBe("POST");
    expect(body).toEqual({ name: "Lançamento", member_ids: [4, 7] });
    await createTeamChatGroup({ name: "Só eu" });
    expect(last().body).toEqual({ name: "Só eu" });
  });

  it("renomeia, arquiva e desarquiva pelas rotas do canal", async () => {
    await renameTeamChatGroup("g 1", "Novo nome");
    expect(last().url).toBe("https://api.test/api/backoffice/team-chat/groups/g%201");
    expect(last().init.method).toBe("PATCH");
    expect(last().body).toEqual({ name: "Novo nome" });
    await setTeamChatGroupArchived("g1", true);
    expect(last().url).toMatch(/\/groups\/g1\/archive$/);
    await setTeamChatGroupArchived("g1", false);
    expect(last().url).toMatch(/\/groups\/g1\/unarchive$/);
  });

  it("lista canais pedindo os arquivados só quando preciso", async () => {
    globalThis.fetch = vi.fn(async () => ok([group])) as unknown as typeof fetch;
    const list = await listTeamChatGroups({ includeArchived: true });
    expect(last().url).toBe("https://api.test/api/backoffice/team-chat/groups?per_page=100&include_archived=true");
    expect(list[0].kind).toBe("group");
    await listTeamChatGroups();
    expect(last().url).toBe("https://api.test/api/backoffice/team-chat/groups?per_page=100");
  });

  it("adiciona e tira pessoas; sair é tirar a si mesmo", async () => {
    globalThis.fetch = vi.fn(async () => ok([{ user_id: 4, name: "Ana", avatar: null, role: "member" }])) as unknown as typeof fetch;
    const added = await addTeamChatGroupMembers("g1", [4]);
    expect(last().body).toEqual({ user_ids: [4] });
    expect(added[0]).toMatchObject({ user_id: 4, name: "Ana" });
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 204, json: async () => null }) as unknown as Response) as unknown as typeof fetch;
    await removeTeamChatGroupMember("g1", 4);
    expect(last().url).toMatch(/\/groups\/g1\/members\/4$/);
    expect(last().init.method).toBe("DELETE");
  });

  it("traduz os códigos de recusa dos canais", () => {
    expect(groupErrorText({ code: "TEAM_CHAT_GROUP_FORBIDDEN" }, "x")).toMatch(/dono ou um administrador/);
    expect(groupErrorText({ code: "TEAM_CHAT_GROUP_ARCHIVED" }, "x")).toMatch(/arquivado/);
    expect(groupErrorText(new Error("Falhou"), "x")).toBe("Falhou");
    expect(groupErrorText(null, "padrão")).toBe("padrão");
  });
});
