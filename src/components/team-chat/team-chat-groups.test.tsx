import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TeamChatConversation, TeamChatMember } from "@/shared/services/team-chat";

import { ConversationList } from "./conversation-list";
import { GroupDetails } from "./group-details";
import { NewGroup } from "./new-group";

const conv = (over: Partial<TeamChatConversation>): TeamChatConversation => ({ id: "c", kind: "direct", title: "Ana", peer: { user_id: 5, name: "Ana", avatar: null }, group: null, last_message: null, unread: 0, peer_last_read_message_id: null, ...over });
const team = conv({ id: "t", kind: "channel", title: "Equipe", peer: null });
const canal = conv({ id: "g", kind: "group", title: "Lançamento", peer: null, group: { name: "Lançamento", archived: false, archived_at: null, created_by: 1, members_count: 3, is_member: true } });
const arquivado = conv({ id: "a", kind: "group", title: "Antigo", peer: null, group: { name: "Antigo", archived: true, archived_at: "2026-11-01", created_by: 1, members_count: 2, is_member: true } });
const people: TeamChatMember[] = [
  { user_id: 4, name: "Bia Souza", avatar: null, role: "member" },
  { user_id: 7, name: "Caio Lima", avatar: null, role: "admin" },
];

const listProps = { me: 1, status: "ready" as const, onRetry: vi.fn(), onSelect: vi.fn(), onNew: vi.fn(), selectedId: null };

describe("lista com canais", () => {
  it("separa Canal, Canais, Conversas diretas e Arquivados, com o total de pessoas no canal", () => {
    render(<ConversationList {...listProps} conversations={[team, canal, conv({ id: "d" })]} archived={[arquivado]} />);
    for (const title of ["Canal", "Canais", "Conversas diretas", "Arquivados"]) expect(screen.getByText(title, { selector: ".mc-sec" })).toBeInTheDocument();
    expect(screen.getByText("3 pessoas")).toBeInTheDocument();
    expect(screen.getByText("Arquivado")).toBeInTheDocument();
  });

  it("'Novo canal' só aparece quando a tela recebe a ação (dono/administrador com o plano)", () => {
    const onNewGroup = vi.fn();
    const { rerender } = render(<ConversationList {...listProps} conversations={[team]} />);
    expect(screen.queryByRole("button", { name: /Novo canal/ })).toBeNull();
    rerender(<ConversationList {...listProps} conversations={[team]} onNewGroup={onNewGroup} />);
    fireEvent.click(screen.getByRole("button", { name: /Novo canal/ }));
    expect(onNewGroup).toHaveBeenCalled();
  });
});

describe("novo canal", () => {
  it("pede o nome, deixa escolher pessoas e entrega nome aparado e os ids", () => {
    const onCreate = vi.fn();
    render(<NewGroup members={people} isLoading={false} isError={false} onRetry={vi.fn()} creating={false} blockedReason={null} onCreate={onCreate} onBack={vi.fn()} />);
    const create = screen.getByRole("button", { name: /Criar canal/ });
    expect(create).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Nome do canal/), { target: { value: "  Lançamento  " } });
    fireEvent.click(screen.getByLabelText(/Bia Souza/));
    expect(create).toBeEnabled();
    fireEvent.click(create);
    expect(onCreate).toHaveBeenCalledWith({ name: "Lançamento", memberIds: [4] });
  });
});

describe("detalhes do canal", () => {
  const base = { conversation: canal, me: 1, members: [{ user_id: 1, name: "Eu", avatar: null, role: "owner" }, { user_id: 4, name: "Bia Souza", avatar: null, role: "member" }], membersLoading: false, membersError: false, onRetryMembers: vi.fn(), candidates: people, busy: false, onRename: vi.fn(), onAdd: vi.fn(), onRemove: vi.fn(), onLeave: vi.fn(), onSetArchived: vi.fn(), onBack: vi.fn() };

  it("quem gerencia renomeia, tira pessoas, adiciona e arquiva; ninguém tira a si mesmo pela lista", () => {
    const onRename = vi.fn();
    const onRemove = vi.fn();
    const onAdd = vi.fn();
    const onSetArchived = vi.fn();
    render(<GroupDetails {...base} canManage onRename={onRename} onRemove={onRemove} onAdd={onAdd} onSetArchived={onSetArchived} />);
    fireEvent.change(screen.getByLabelText("Nome do canal"), { target: { value: "Novo nome" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(onRename).toHaveBeenCalledWith("Novo nome");
    const list = within(screen.getByRole("list", { name: "Pessoas do canal" }));
    expect(list.queryByRole("button", { name: /Tirar Eu/ })).toBeNull();
    fireEvent.click(list.getByRole("button", { name: /Tirar Bia Souza/ }));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ user_id: 4 }));
    fireEvent.click(screen.getByLabelText(/Caio Lima/));
    fireEvent.click(screen.getByRole("button", { name: /Adicionar/ }));
    expect(onAdd).toHaveBeenCalledWith([7]);
    fireEvent.click(screen.getByRole("button", { name: "Arquivar canal" }));
    expect(onSetArchived).toHaveBeenCalledWith(true);
  });

  it("quem não gerencia só vê as pessoas e pode sair", () => {
    const onLeave = vi.fn();
    render(<GroupDetails {...base} canManage={false} onLeave={onLeave} />);
    expect(screen.queryByLabelText("Nome do canal")).toBeNull();
    expect(screen.queryByRole("button", { name: "Arquivar canal" })).toBeNull();
    expect(screen.queryByText("Adicionar pessoas")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sair do canal" }));
    expect(onLeave).toHaveBeenCalled();
  });

  it("canal arquivado mostra o aviso de só leitura e oferece desarquivar", () => {
    render(<GroupDetails {...base} canManage conversation={arquivado} />);
    expect(screen.getByText(/arquivado: ninguém envia mensagens/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desarquivar canal" })).toBeInTheDocument();
    expect(screen.queryByText("Adicionar pessoas")).toBeNull();
  });
});
