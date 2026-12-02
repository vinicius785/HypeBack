/**
 * Grupos criados pelo Admin com o mesmo processo dos grupos de campanha: participantes (listar, convidar criadores do catálogo,
 * remover) e a chave "Trancar entrada" (ninguém entra sozinho), na criação e no grupo já criado.
 *
 * O QUE NÃO PODE ACONTECER:
 *   - buscar criadores antes do mínimo de letras;
 *   - o admin ficar sem como adicionar com a entrada trancada;
 *   - tirar um moderador pela aba de participantes (isso é na aba Moderadores).
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  getGroup: vi.fn(),
  listGroupPosts: vi.fn(),
  listGroupMessages: vi.fn(),
  deleteGroupMessage: vi.fn(),
  listGroupMembers: vi.fn(),
  addGroupMembersBulk: vi.fn(),
  removeGroupMember: vi.fn(),
  updateGroup: vi.fn(),
  createGroup: vi.fn(),
}));
const admin = vi.hoisted(() => ({ adminList: vi.fn() }));

vi.mock("@/shared/services/groups", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/services/groups")>()),
  ...svc,
}));
vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminList: admin.adminList,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id: 1, name: "Admin" } }) }));

import { renderAdminRoute } from "@/test/render-admin-route";
import type { CommunityGroupDetail } from "@/shared/types";

import { GroupDetailDialog } from "./group-detail-dialog";
import { GroupNewDialog } from "./group-new-dialog";

const GROUP: CommunityGroupDetail = {
  id: "g1",
  name: "Mentoria",
  description: "Grupo fechado",
  cover_url: null,
  icon_name: null,
  icon_color: null,
  required_level: null,
  required_hype_points: null,
  members_count: 2,
  is_official: false,
  entry_locked: true,
  posts_count: 0,
  deleted_at: null,
  created_at: "2026-09-01T10:00:00.000Z",
  updated_at: "2026-09-01T10:00:00.000Z",
  rules: null,
  moderators: [],
};

const MEMBERS = {
  items: [
    { user_id: 7, name: "Caio Teodoro", username: "caio", role: "member", joined_at: "2026-11-02T12:00:00Z" },
    { user_id: 8, name: "Rafa Lima", username: "rafa", role: "moderator", joined_at: "2026-11-01T12:00:00Z" },
  ],
  meta: { page: 1, per_page: 20, total: 2, total_pages: 1 },
};

const creatorsPage = (rows: Array<{ id: number; name: string; email: string }>) => ({
  data: rows.map((r) => ({ ...r, photo: null, status: "active", created_at: "2026-10-01T10:00:00Z", registration: { state: "complete", flags: {} } })),
  meta: { page: 1, per_page: 8, total: rows.length, total_pages: 1 },
});

function renderDetail() {
  return renderAdminRoute(
    [
      { path: "/admin/groups", component: () => <div>lista de grupos</div> },
      { path: "/admin/groups/$groupId", component: () => <GroupDetailDialog groupId="g1" /> },
    ],
    "/admin/groups/g1",
  );
}

beforeEach(() => {
  Object.values(svc).forEach((fn) => fn.mockReset());
  admin.adminList.mockReset();
  svc.getGroup.mockResolvedValue(GROUP);
  svc.listGroupMessages.mockResolvedValue({ items: [], meta: { next_cursor: null, has_more: false } });
  svc.listGroupPosts.mockResolvedValue({ items: [], meta: { next_cursor: null, has_more: false } });
  svc.listGroupMembers.mockResolvedValue(MEMBERS);
  svc.removeGroupMember.mockResolvedValue(undefined);
  svc.updateGroup.mockResolvedValue(GROUP);
  svc.createGroup.mockResolvedValue({ ...GROUP, id: "g-new" });
  admin.adminList.mockImplementation(async (_path: string, params?: Record<string, unknown>) =>
    String(params?.search ?? "").toLowerCase().includes("bia") ? creatorsPage([{ id: 20, name: "Bia Santos", email: "bia@creator.com" }]) : creatorsPage([]),
  );
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

async function openMembers() {
  const ctx = renderDetail();
  const user = userEvent.setup();
  await screen.findByRole("dialog", { name: "Mentoria" });
  await user.click(await screen.findByRole("button", { name: /Ver participantes/ }));
  await screen.findByText("Caio Teodoro");
  return { ...ctx, user };
}

describe("Participantes do grupo", () => {
  it("lista quem está no grupo e avisa que a entrada está trancada", async () => {
    await openMembers();
    expect(screen.getByText(/Entrada só por convite: os criadores entram quando você os adiciona/)).toBeInTheDocument();
    expect(svc.listGroupMembers).toHaveBeenCalledWith("g1", expect.objectContaining({ page: 1 }));
  });

  it("tira um participante com confirmação; moderador não tem o botão aqui", async () => {
    const { user } = await openMembers();
    expect(screen.queryByRole("button", { name: "Remover Rafa Lima do grupo" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remover Caio Teodoro do grupo" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Tirar do grupo" }));
    await waitFor(() => expect(svc.removeGroupMember).toHaveBeenCalledWith("g1", 7));
  });

  it("convida criadores do catálogo: só busca depois do mínimo de letras e adiciona em lote", async () => {
    svc.addGroupMembersBulk.mockResolvedValue({
      items: [{ user_id: 20, status: "joined" }],
      meta: { joined: 1, already_member: 0, failed: 0 },
    });
    const { user } = await openMembers();
    await user.click(screen.getByRole("button", { name: "Adicionar criadores ao grupo" }));
    const dialog = await screen.findByRole("dialog", { name: "Adicionar criadores ao grupo" });
    const search = within(dialog).getByLabelText("Buscar criador");

    expect(within(dialog).getByText(/Digite pelo menos 2 letras/)).toBeInTheDocument();
    await user.type(search, "b");
    expect(admin.adminList).not.toHaveBeenCalled();
    await user.type(search, "ia");
    await user.click(await within(dialog).findByRole("checkbox", { name: /Bia Santos/ }));
    await user.click(within(dialog).getByRole("button", { name: "Adicionar 1 criador" }));

    await waitFor(() => expect(svc.addGroupMembersBulk).toHaveBeenCalledWith("g1", [20]));
  });

  it("quem não entrou fica listado com o motivo e continua marcado", async () => {
    svc.addGroupMembersBulk.mockResolvedValue({
      items: [{ user_id: 20, status: "failed", reason: "not_a_creator" }],
      meta: { joined: 0, already_member: 0, failed: 1 },
    });
    const { user } = await openMembers();
    await user.click(screen.getByRole("button", { name: "Adicionar criadores ao grupo" }));
    const dialog = await screen.findByRole("dialog", { name: "Adicionar criadores ao grupo" });
    await user.type(within(dialog).getByLabelText("Buscar criador"), "bia");
    await user.click(await within(dialog).findByRole("checkbox", { name: /Bia Santos/ }));
    await user.click(within(dialog).getByRole("button", { name: "Adicionar 1 criador" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Bia Santos: não é criador");
  });
});

describe("Erros de domínio dos participantes", () => {
  it("tirar quem modera o grupo explica onde rebaixar antes", async () => {
    svc.removeGroupMember.mockRejectedValue(Object.assign(new Error("x"), { status: 409, code: "member_is_moderator" }));
    const { user } = await openMembers();
    await user.click(screen.getByRole("button", { name: "Remover Caio Teodoro do grupo" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Tirar do grupo" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Tire o papel na aba Moderadores");
  });
});

describe("Acesso: só por convite", () => {
  it("no grupo criado, 'Só por convite' é uma das opções de acesso e vai junto com 'Salvar alterações'", async () => {
    svc.getGroup.mockResolvedValue({ ...GROUP, entry_locked: false });
    renderDetail();
    const user = userEvent.setup();
    await screen.findByRole("dialog", { name: "Mentoria" });
    await user.click(await screen.findByRole("button", { name: "Configurar o grupo Mentoria" }));
    await user.click(await screen.findByRole("menuitem", { name: "Editar grupo" }));
    const edit = await screen.findByRole("dialog", { name: "Editar grupo" });
    await user.click(within(edit).getByRole("button", { name: /Só por convite/ }));
    expect(svc.updateGroup).not.toHaveBeenCalled(); // não grava sozinho
    await user.click(within(edit).getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(svc.updateGroup).toHaveBeenCalled());
    expect(svc.updateGroup.mock.calls[0][1]).toMatchObject({ entry_locked: true, required_level: null, required_hype_points: null });
  });

  it("na criação, 'Só por convite' vale no lugar de nível e HypePoints e os criadores marcados entram logo depois", async () => {
    svc.addGroupMembersBulk.mockResolvedValue({ items: [{ user_id: 20, status: "joined" }], meta: { joined: 1, already_member: 0, failed: 0 } });
    renderAdminRoute(
      [
        { path: "/admin/groups", component: () => <div>lista de grupos</div> },
        { path: "/admin/groups/new", component: GroupNewDialog },
        { path: "/admin/groups/$groupId", component: () => <div>detalhe do grupo</div> },
      ],
      "/admin/groups/new",
    );
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Nome/), "Grupo fechado");
    await user.type(screen.getByLabelText(/Descrição/), "Só entra quem eu convidar");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(await screen.findByRole("button", { name: /Só por convite/ }));
    expect(screen.queryByLabelText("Nível mínimo")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    // terceiro passo: escolhe criadores do catálogo
    expect(await screen.findByText(/é aqui que você escolhe quem vai participar/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Buscar criador"), "bia");
    await user.click(await screen.findByRole("checkbox", { name: /Bia Santos/ }));
    await user.click(screen.getByRole("button", { name: "Criar e adicionar 1" }));

    await waitFor(() => expect(svc.createGroup).toHaveBeenCalled());
    expect(svc.createGroup.mock.calls[0][0]).toMatchObject({ name: "Grupo fechado", entry_locked: true, required_level: null });
    await waitFor(() => expect(svc.addGroupMembersBulk).toHaveBeenCalledWith("g-new", [20]));
    expect(await screen.findByText("detalhe do grupo")).toBeInTheDocument();
  });
});

describe("Conversa do grupo", () => {
  const msg = (id: string, text: string, created_at: string, name = "Ana") => ({
    id,
    text,
    created_at,
    image_url: null,
    video_url: null,
    video_thumbnail_url: null,
    attachments: null,
    author: { id: "u1", name, avatar_url: null },
  });

  it("abre na conversa e carrega as mensagens anteriores pelo cursor, até 'Início da conversa'", async () => {
    svc.listGroupMessages
      .mockResolvedValueOnce({ items: [msg("m2", "Mensagem nova", "2026-11-10T12:00:00Z")], meta: { next_cursor: "c1", has_more: true } })
      .mockResolvedValue({ items: [msg("m1", "Mensagem antiga", "2026-11-01T12:00:00Z")], meta: { next_cursor: null, has_more: false } });
    renderDetail();
    const user = userEvent.setup();
    await screen.findByText("Mensagem nova");
    expect(screen.queryByText("Mensagem antiga")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Carregar mensagens anteriores" }));
    expect(await screen.findByText("Mensagem antiga")).toBeInTheDocument();
    expect(svc.listGroupMessages).toHaveBeenLastCalledWith("g1", { limit: 40, cursor: "c1" });
    expect(screen.getByText("Início da conversa")).toBeInTheDocument();
  });

  it("apagar uma mensagem pede confirmação e chama a API", async () => {
    svc.listGroupMessages.mockResolvedValue({ items: [msg("m2", "Mensagem ruim", "2026-11-10T12:00:00Z", "Caio")], meta: { next_cursor: null, has_more: false } });
    svc.deleteGroupMessage.mockResolvedValue(undefined);
    renderDetail();
    const user = userEvent.setup();
    await screen.findByText("Mensagem ruim");
    await user.click(screen.getByRole("button", { name: "Apagar a mensagem de Caio" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Mensagem ruim")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(svc.deleteGroupMessage).toHaveBeenCalledWith("g1", "m2"));
  });

  it("grupo arquivado mostra a conversa, mas não oferece escrever", async () => {
    svc.getGroup.mockResolvedValue({ ...GROUP, deleted_at: "2026-11-20T10:00:00Z" });
    svc.listGroupMessages.mockResolvedValue({ items: [msg("m1", "Oi", "2026-11-10T12:00:00Z")], meta: { next_cursor: null, has_more: false } });
    renderDetail();
    await screen.findByText("Oi");
    expect(screen.getByText(/Grupo arquivado: não recebe mensagens novas/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Mensagem para o grupo")).not.toBeInTheDocument();
  });
});
