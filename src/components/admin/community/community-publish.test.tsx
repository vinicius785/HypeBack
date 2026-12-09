/**
 * Escrever no feed pelo Backoffice e criar personagem: o campo é o composer do projeto, o menu de
 * quem assina só traz conta oficial, os erros do contrato saem em português, e o personagem fica
 * marcado na Equipe com o selo travado.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posts = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn(), comments: vi.fn(), replies: vi.fn(), removeComment: vi.fn() }));
const members = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), labels: vi.fn(), createLabel: vi.fn(), renameLabel: vi.fn(), deleteLabel: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), dismiss: vi.fn() }));

vi.mock("@/shared/services/community-posts", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  listCommunityPosts: posts.list,
  createCommunityPost: posts.create,
  deleteCommunityPost: posts.remove,
  listPostComments: posts.comments,
  listPostCommentReplies: posts.replies,
  deletePostComment: posts.removeComment,
}));
vi.mock("@/shared/services/community-members", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  listCommunityMembers: members.list,
  createPersona: members.create,
  updateCommunityMember: members.update,
  listCommunityLabels: members.labels,
  createCommunityLabel: members.createLabel,
  renameCommunityLabel: members.renameLabel,
  deleteCommunityLabel: members.deleteLabel,
}));
vi.mock("sonner", () => ({ toast: toasts }));

import { renderAdminRoute } from "@/test/render-admin-route";

import { CommunityComposer } from "./community-composer";
import { PersonaDialog } from "./persona-dialog";
import { CommunityTeam } from "./community-team";
import { cleanUsername } from "./persona-dialog";

function member(over: Record<string, unknown> = {}) {
  return {
    id: "5350",
    name: "Equipe Hype",
    username: "equipe.hype",
    email: "equipe@hype.test",
    avatar_url: null,
    is_moderator: false,
    is_verified: true,
    verified_at: "2026-11-01T10:00:00.000Z",
    is_persona: true,
    ...over,
  };
}

function page(items: unknown[]) {
  return { items, meta: { page: 1, per_page: 20, total: items.length, total_pages: 1 } };
}

function renderPublish() {
  renderAdminRoute([{ path: "/admin/groups", component: () => <CommunityComposer /> }], "/admin/groups");
}

/** O círculo de quem assina: sem escolha ele é só o traçado, então o nome acessível é a única pista. */
const circulo = () => screen.findByRole("button", { name: /Escolher de qual conta oficial|Enviando como/ });

/** Abre o menu de quem assina e escolhe pelo nome. */
async function pickAuthor(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: /Escolher de qual conta oficial/ }));
  await user.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

const campo = () => screen.getByRole("textbox", { name: "Mensagem" });
const enviar = () => screen.getByRole("button", { name: "Enviar mensagem" });

beforeEach(() => {
  Object.values(posts).forEach((m) => m.mockReset());
  Object.values(members).forEach((m) => m.mockReset());
  Object.values(toasts).forEach((m) => m.mockReset());
  members.list.mockResolvedValue(page([member(), member({ id: "77", name: "Marina Alves", username: "marina", is_persona: false })]));
  posts.create.mockResolvedValue({ id: "p9" });
  members.create.mockResolvedValue(member({ name: "Hypezinho", username: "hypezinho" }));
  members.update.mockResolvedValue(member());
  members.labels.mockResolvedValue([{ id: "lab-1", name: "Equipe" }]);
  members.createLabel.mockResolvedValue({ id: "lab-2", name: "Suporte" });
});

afterEach(cleanup);

describe("Escrever no feed", () => {
  it("usa o composer do projeto, não um formulário próprio", async () => {
    renderPublish();
    // A mesma peça do Atendimento, do team-chat, da franquia e dos criadores: campo "Mensagem",
    // clipe de anexo e botão de enviar. Se um dia alguém trocar por um <form> à parte, isto quebra.
    expect(await screen.findByRole("textbox", { name: "Mensagem" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar mensagem" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anexar arquivo" })).toBeInTheDocument();
  });

  it("só busca contas quando o menu abre, e só as oficiais", async () => {
    renderPublish();
    // Fechado não consulta: o feed carrega sem ir atrás de uma lista que quase nunca é aberta.
    expect(members.list).not.toHaveBeenCalled();
    await userEvent.setup().click(await circulo());
    await waitFor(() => expect(members.list).toHaveBeenCalled());
    expect(members.list.mock.calls[0][0]).toMatchObject({ filter: "verified" });
  });

  it("o círculo mostra a cara de quem assina depois de escolher", async () => {
    const user = userEvent.setup();
    renderPublish();
    await pickAuthor(user, "Equipe Hype");
    expect(await screen.findByRole("button", { name: /Enviando como Equipe Hype/ })).toBeInTheDocument();
  });

  it("a lista termina com um jeito de criar personagem", async () => {
    const user = userEvent.setup();
    renderPublish();
    await user.click(await circulo());
    await user.click(await screen.findByRole("button", { name: "Novo personagem" }));
    expect(await screen.findByRole("dialog", { name: /personagem/i })).toBeInTheDocument();
  });

  it("marca o personagem na lista do menu, porque o selo não o separa", async () => {
    const user = userEvent.setup();
    renderPublish();
    await user.click(await circulo());
    const persona = await screen.findByRole("option", { name: /Equipe Hype/ });
    expect(within(persona).getByText(/Personagem/)).toBeInTheDocument();
    const pessoa = await screen.findByRole("option", { name: /Marina Alves/ });
    expect(within(pessoa).queryByText(/Personagem/)).toBeNull();
  });

  it("o campo diz de quem a mensagem vai sair, depois de escolher", async () => {
    const user = userEvent.setup();
    renderPublish();
    await pickAuthor(user, "Equipe Hype");
    expect(await screen.findByPlaceholderText("Escreva como Equipe Hype")).toBeInTheDocument();
  });

  it("sem escolher de quem sai, não publica e diz o que falta", async () => {
    const user = userEvent.setup();
    renderPublish();
    await user.type(await screen.findByRole("textbox", { name: "Mensagem" }), "Bom dia");
    await user.click(enviar());
    expect(await screen.findByText("Escolha de qual conta oficial a publicação sai.")).toBeInTheDocument();
    expect(posts.create).not.toHaveBeenCalled();
  });

  it("publica com o id do autor como NÚMERO, que é o que o contrato pede", async () => {
    const user = userEvent.setup();
    renderPublish();
    await pickAuthor(user, "Equipe Hype");
    await user.type(campo(), "Bom dia, comunidade!");
    await user.click(enviar());
    await waitFor(() => expect(posts.create).toHaveBeenCalled());
    expect(posts.create.mock.calls[0][0]).toMatchObject({ content: "Bom dia, comunidade!", authorId: 5350 });
    expect(typeof posts.create.mock.calls[0][0].authorId).toBe("number");
    expect(toasts.success).toHaveBeenCalledWith("Publicado no feed", expect.anything());
  });

  it("autor sem selo: o erro do contrato vira frase com saída, não o texto do servidor", async () => {
    const user = userEvent.setup();
    posts.create.mockRejectedValue(Object.assign(new Error("author_not_official"), { status: 422, code: "author_not_official" }));
    renderPublish();
    await pickAuthor(user, "Equipe Hype");
    await user.type(campo(), "Oi");
    await user.click(enviar());
    expect(await screen.findByText("Essa conta perdeu o selo de conta oficial. Escolha outra.")).toBeInTheDocument();
  });
});

describe("Novo personagem", () => {
  it("arruma o @ enquanto digita, em vez de acusar erro depois", () => {
    expect(cleanUsername("@Equipe HYPE!")).toBe("equipehype");
    expect(cleanUsername("time_1.2-3")).toBe("time_1.2-3");
  });

  it("cria com nome e @usuário, e avisa em uma frase", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderAdminRoute([{ path: "/admin/groups", component: () => <PersonaDialog onClose={onClose} /> }], "/admin/groups");
    await user.type(await screen.findByLabelText("Nome"), "Hypezinho");
    await user.type(screen.getByLabelText("@usuário"), "Hypezinho");
    await user.click(screen.getByRole("button", { name: "Criar personagem" }));
    await waitFor(() => expect(members.create).toHaveBeenCalled());
    expect(members.create.mock.calls[0][0]).toMatchObject({ name: "Hypezinho", username: "hypezinho" });
    expect(toasts.success.mock.calls[0][0]).toBe("Personagem criado.");
    expect(onClose).toHaveBeenCalled();
  });

  it("@ repetido: diz o que fazer, sem o código do servidor", async () => {
    const user = userEvent.setup();
    members.create.mockRejectedValue(Object.assign(new Error("username_taken"), { status: 409, code: "username_taken" }));
    renderAdminRoute([{ path: "/admin/groups", component: () => <PersonaDialog onClose={vi.fn()} /> }], "/admin/groups");
    await user.type(await screen.findByLabelText("Nome"), "Hypezinho");
    await user.type(screen.getByLabelText("@usuário"), "equipe.hype");
    await user.click(screen.getByRole("button", { name: "Criar personagem" }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(toasts.error.mock.calls[0][0]).toBe("Este @usuário já está em uso. Escolha outro.");
  });

  it("não existe interruptor de selo no formulário: o servidor grava sempre", async () => {
    renderAdminRoute([{ path: "/admin/groups", component: () => <PersonaDialog onClose={vi.fn()} /> }], "/admin/groups");
    await screen.findByLabelText("Nome");
    expect(screen.queryByRole("switch", { name: /[Vv]erificad/ })).toBeNull();
  });
});

describe("Equipe: o personagem fica marcado", () => {
  function renderTeam() {
    return renderAdminRoute([{ path: "/admin/groups", component: () => <CommunityTeam tools={null} /> }], "/admin/groups");
  }

  it("mostra a etiqueta Personagem, trava o selo e diz o motivo para quem não vê o balão", async () => {
    renderTeam();
    expect(await screen.findByText("Personagem")).toBeInTheDocument();
    // O motivo está no NOME acessível, não só no `title`: botão desabilitado não recebe foco, e o
    // balão não existe para quem usa toque ou leitor de tela.
    const selo = screen.getByRole("switch", { name: "Verificado: Equipe Hype — Personagem é sempre uma conta oficial: o selo não sai." });
    expect(selo).toBeDisabled();
    expect(selo).toHaveAttribute("data-locked", "true");
  });

  it("na conta de uma pessoa o selo continua destravado", async () => {
    members.list.mockResolvedValue(page([member({ id: "77", name: "Marina Alves", is_persona: false })]));
    renderTeam();
    const selo = await screen.findByRole("switch", { name: "Verificado: Marina Alves" });
    expect(selo).toBeEnabled();
    expect(screen.queryByText("Personagem")).toBeNull();
  });
});

describe("Etiqueta do personagem", () => {
  const abrirCadastro = () =>
    renderAdminRoute([{ path: "/admin/groups", component: () => <PersonaDialog onClose={vi.fn()} /> }], "/admin/groups");

  const abrirLista = async (user: ReturnType<typeof userEvent.setup>) => {
    const gatilho = await screen.findByRole("button", { name: /Etiqueta/ });
    await user.click(gatilho);
    return gatilho;
  };

  it("o campo fica ao lado do nome e começa sem etiqueta", async () => {
    abrirCadastro();
    // Etiqueta é opcional: o estado de partida diz isso, não um nome qualquer.
    expect(await screen.findByRole("button", { name: /Etiqueta/ })).toHaveTextContent("Sem etiqueta");
  });

  it("a lista traz as etiquetas cadastradas, e só busca quando é aberta", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await screen.findByRole("button", { name: /Etiqueta/ });
    expect(members.labels).not.toHaveBeenCalled();
    await abrirLista(user);
    expect(await screen.findByRole("button", { name: /Equipe/ })).toBeInTheDocument();
  });

  it("a etiqueta escolhida vai junto no cadastro, pelo id", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: /Equipe/ }));
    await user.type(screen.getByLabelText("Nome"), "Maya");
    await user.type(screen.getByLabelText("@usuário"), "maya");
    await user.click(screen.getByRole("button", { name: "Criar personagem" }));
    await waitFor(() => expect(members.create).toHaveBeenCalled());
    expect(members.create.mock.calls[0][0]).toMatchObject({ labelId: "lab-1" });
  });

  it("'Nova etiqueta' cria ali mesmo, sem abrir outro diálogo por cima", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Nova etiqueta" }));

    // O cadastro do personagem continua aberto e preenchível: não virou um segundo diálogo.
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("Equipe"), "Suporte");
    await user.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(members.createLabel).toHaveBeenCalledWith("Suporte"));
    // Já volta escolhida, para ser usada no personagem que está sendo criado.
    await waitFor(() => expect(screen.getByRole("button", { name: /Etiqueta/ })).toHaveTextContent("Suporte"));
  });

  it("renomear troca o nome na lista, sem sair do cadastro", async () => {
    const user = userEvent.setup();
    members.renameLabel.mockResolvedValue({ id: "lab-1", name: "Equipe VNH" });
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Renomear" }));
    const campo = screen.getByPlaceholderText("Equipe");
    await user.clear(campo);
    await user.type(campo, "Equipe VNH");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(members.renameLabel).toHaveBeenCalledWith("lab-1", "Equipe VNH"));
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
  });

  it("excluir avisa quantos personagens perdem o chip, e confirma na própria linha", async () => {
    const user = userEvent.setup();
    members.labels.mockResolvedValue([{ id: "lab-1", name: "Equipe", personas_count: 3 }]);
    members.deleteLabel.mockResolvedValue(undefined);
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    // O número informa, não promete exatidão — e a palavra é Excluir, que é o que acontece na tela.
    expect(screen.getByText("3 personagens usam esta etiqueta. O chip deles some.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(members.deleteLabel).toHaveBeenCalledWith("lab-1"));
  });

  it("Esc fecha a lista, nunca o cadastro inteiro", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await user.type(await screen.findByLabelText("Nome"), "Maya");
    await abrirLista(user);
    await screen.findByRole("button", { name: /Equipe/ });
    await user.keyboard("{Escape}");
    // O cadastro continua de pé e o que já estava escrito não se perdeu.
    expect(screen.getByLabelText("Nome")).toHaveValue("Maya");
  });

  it("lista vazia diz isso, em vez de parecer quebrada", async () => {
    const user = userEvent.setup();
    members.labels.mockResolvedValue([]);
    abrirCadastro();
    await abrirLista(user);
    expect(await screen.findByText("Nenhuma etiqueta ainda.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nova etiqueta" })).toBeInTheDocument();
  });

  it("sem a rota, o erro de carregar diz isso e oferece tentar de novo", async () => {
    const user = userEvent.setup();
    members.labels.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404 }));
    abrirCadastro();
    await abrirLista(user);
    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("ainda não tem esta função");
    expect(within(aviso).getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("nome repetido sai em português, não como código da API", async () => {
    const user = userEvent.setup();
    members.createLabel.mockRejectedValue(Object.assign(new Error("duplicate"), { code: "label_name_taken" }));
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Nova etiqueta" }));
    await user.type(screen.getByPlaceholderText("Equipe"), "equipe");
    await user.click(screen.getByRole("button", { name: "Criar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma etiqueta com esse nome.");
  });

  it("sem a rota no servidor, diz isso em vez de mandar tentar de novo", async () => {
    const user = userEvent.setup();
    members.createLabel.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404 }));
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Nova etiqueta" }));
    await user.type(screen.getByPlaceholderText("Equipe"), "Suporte");
    await user.click(screen.getByRole("button", { name: "Criar" }));
    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("ainda não tem esta função");
    expect(aviso).not.toHaveTextContent("Tente novamente");
  });

  it("etiqueta excluída por outra pessoa não vira 'espere o deploy'", async () => {
    const user = userEvent.setup();
    members.renameLabel.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404, code: "label_not_found" }));
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Renomear" }));
    const campo = screen.getByPlaceholderText("Equipe");
    await user.clear(campo);
    await user.type(campo, "Equipe VNH");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    // 404 com código é outra coisa que 404 sem código: aqui a etiqueta sumiu, a rota existe.
    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("não existe mais");
    expect(aviso).not.toHaveTextContent("ainda não tem esta função");
  });

  it("excluir uma etiqueta que já sumiu não vira erro: ela já não está lá", async () => {
    const user = userEvent.setup();
    members.deleteLabel.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404, code: "label_not_found" }));
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(members.deleteLabel).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

