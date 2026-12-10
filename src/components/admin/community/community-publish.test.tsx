/**
 * Escrever no feed pelo Backoffice e criar personagem: o campo é o composer do projeto, o menu de
 * quem assina só traz conta oficial, os erros do contrato saem em português, e o personagem fica
 * marcado na Equipe com o selo travado.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posts = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn(), comments: vi.fn(), replies: vi.fn(), removeComment: vi.fn() }));
const members = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), editPersona: vi.fn(), update: vi.fn(), labels: vi.fn(), createLabel: vi.fn(), renameLabel: vi.fn(), deleteLabel: vi.fn() }));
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
  updatePersona: members.editPersona,
  updateCommunityMember: members.update,
  listCommunityLabels: members.labels,
  createCommunityLabel: members.createLabel,
  updateCommunityLabel: members.renameLabel,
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
  members.editPersona.mockResolvedValue(member({ name: "Equipe Hype BR" }));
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

  it("separa quem é gente de quem é personagem, em duas seções", async () => {
    const user = userEvent.setup();
    renderPublish();
    await user.click(await circulo());

    // Antes isto era um "· Personagem" no fim de cada linha. A seção diz a mesma coisa uma vez só,
    // e a escolha fica entre dois grupos em vez de entre nove linhas parecidas.
    const personagens = await screen.findByRole("group", { name: "Personagens" });
    expect(within(personagens).getByRole("option", { name: /Equipe Hype/ })).toBeInTheDocument();

    const oficiais = screen.getByRole("group", { name: "Contas oficiais" });
    expect(within(oficiais).getByRole("option", { name: /Marina Alves/ })).toBeInTheDocument();
    // E o personagem NÃO aparece também entre as contas: cada um numa seção só.
    expect(within(oficiais).queryByRole("option", { name: /Equipe Hype/ })).toBeNull();
  });

  it("seção sem ninguém não aparece: título vazio é pior que título nenhum", async () => {
    const user = userEvent.setup();
    // Só gente de verdade, nenhum personagem.
    members.list.mockResolvedValue({
      items: [{ id: "u-1", name: "Marina Alves", username: "marina", avatar_url: null, is_persona: false }],
      meta: { has_more: false, next_cursor: null },
    });
    renderPublish();
    await user.click(await circulo());

    expect(await screen.findByRole("group", { name: "Contas oficiais" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Personagens" })).toBeNull();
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

describe("Equipe: editar o personagem", () => {
  function renderTeam() {
    return renderAdminRoute([{ path: "/admin/groups", component: () => <CommunityTeam tools={null} /> }], "/admin/groups");
  }

  /** Abre o menu da linha e escolhe Editar. */
  async function abrirEdicao(user: ReturnType<typeof userEvent.setup>, nome = "Equipe Hype") {
    await user.click(await screen.findByRole("button", { name: `Ações de “${nome}”` }));
    await user.click(await screen.findByRole("menuitem", { name: "Editar" }));
  }

  it("só o personagem tem o menu: a conta de uma pessoa não oferece editar", async () => {
    renderTeam();
    await screen.findByText("Equipe Hype");
    expect(screen.getByRole("button", { name: "Ações de “Equipe Hype”" })).toBeInTheDocument();
    // A rota recusa pessoa de verdade com `not_a_persona`; a tela nem chega a oferecer.
    expect(screen.queryByRole("button", { name: "Ações de “Marina Alves”" })).toBeNull();
  });

  it("abre já preenchido com o que o personagem tem hoje", async () => {
    const user = userEvent.setup();
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    expect(await screen.findByRole("heading", { name: "Editar personagem" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Equipe Hype");
    expect(screen.getByLabelText("@usuário")).toHaveValue("equipe.hype");
    // Recém-aberto, nada mudou ainda: o botão já nasce travado e com o motivo no nome.
    expect(screen.getByRole("button", { name: "Salvar alterações — nada foi alterado ainda" })).toBeDisabled();
  });

  it("manda só o que mudou, e não o corpo inteiro", async () => {
    const user = userEvent.setup();
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    const nome = await screen.findByLabelText("Nome");
    await user.clear(nome);
    await user.type(nome, "Equipe Hype BR");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(members.editPersona).toHaveBeenCalled());
    // O @ não foi tocado: mandá-lo junto faria o servidor reescrever o e-mail interno à toa, e
    // `description: null` seria recusado com 400.
    expect(members.editPersona.mock.calls[0][0]).toBe("5350");
    expect(members.editPersona.mock.calls[0][1]).toEqual({ name: "Equipe Hype BR" });
    expect(toasts.success.mock.calls[0][0]).toBe("Personagem salvo.");
  });

  it("sem mudar nada não deixa salvar, e diz por quê", async () => {
    const user = userEvent.setup();
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    // Travado: o motivo entra no nome acessível, porque botão desabilitado não recebe foco e o
    // balão não chega a quem usa toque nem leitor de tela.
    const travado = { name: "Salvar alterações — nada foi alterado ainda" };
    expect(await screen.findByRole("button", travado)).toBeDisabled();
    // Mexeu: libera, e o botão volta a se chamar só "Salvar alterações".
    const nome = screen.getByLabelText("Nome");
    await user.type(nome, "!");
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toBeEnabled();
    expect(screen.queryByRole("button", travado)).toBeNull();
    // Voltou ao que era: trava de novo, com o motivo de volta.
    await user.type(nome, "{Backspace}");
    expect(screen.getByRole("button", travado)).toBeDisabled();
    expect(members.editPersona).not.toHaveBeenCalled();
  });

  it("trocar o @ avisa que a URL muda, sem tirar a dica de formato da frente", async () => {
    const user = userEvent.setup();
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    const arroba = await screen.findByLabelText("@usuário");
    // Sem mexer, só a dica de formato.
    expect(screen.queryByText(/O endereço do perfil muda junto/)).toBeNull();
    await user.type(arroba, "x");
    expect(screen.getByText(/O endereço do perfil muda junto/)).toBeInTheDocument();
    // A dica de formato continua: é ela que explica por que o campo corrige o que se digita.
    expect(screen.getByText(/Minúsculas, números, ponto, traço e sublinhado/)).toBeInTheDocument();
    // Campo apagado não é "trocou o @": o aviso sobre links sai de cena.
    await user.clear(arroba);
    expect(screen.queryByText(/O endereço do perfil muda junto/)).toBeNull();
  });

  it("a descrição não é editada aqui, e a tela diz isso em vez de mostrar campo vazio", async () => {
    const user = userEvent.setup();
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    await screen.findByRole("heading", { name: "Editar personagem" });
    // A listagem de membros não devolve a descrição: um campo vazio diria que não há nenhuma.
    expect(screen.queryByLabelText(/Descrição/)).toBeNull();
    expect(screen.getByText(/A descrição não é editada aqui por enquanto/)).toBeInTheDocument();
  });

  it("a foto só se troca: não existe Remover na edição", async () => {
    const user = userEvent.setup();
    members.list.mockResolvedValue(page([member({ avatar_url: "/uploads/equipe.png" })]));
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    await screen.findByRole("heading", { name: "Editar personagem" });
    // A rota recusa foto vazia; um "Remover" tiraria a imagem da tela e não do servidor.
    expect(screen.queryByRole("button", { name: "Remover" })).toBeNull();
  });

  it("personagem apagado por outra pessoa: a mensagem diz o que houve, não que a API caiu", async () => {
    const user = userEvent.setup();
    members.editPersona.mockRejectedValue(
      Object.assign(new Error("persona_not_found"), { status: 404, code: "persona_not_found" }),
    );
    renderTeam();
    await screen.findByText("Equipe Hype");
    await abrirEdicao(user);
    const nome = await screen.findByLabelText("Nome");
    await user.type(nome, " BR");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(toasts.error.mock.calls[0][0]).toBe("Este personagem não existe mais. Atualize a lista.");
  });
});

describe("Etiqueta do personagem", () => {
  const abrirCadastro = () =>
    renderAdminRoute([{ path: "/admin/groups", component: () => <PersonaDialog onClose={vi.fn()} /> }], "/admin/groups");

  /** O chip "Nova" abre o formulário de criar, dentro da própria lista. */
  const abrirNova = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: "Nova" }));
  };

  /** "Editar" é o único interruptor de modo: só depois dele os chips viram alvo de edição. */
  const editar = async (user: ReturnType<typeof userEvent.setup>, nome: string) => {
    await user.click(await screen.findByRole("button", { name: "Editar" }));
    await user.click(await screen.findByRole("button", { name: `Editar ${nome}` }));
  };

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
    await abrirNova(user);

    // O cadastro do personagem continua aberto e preenchível: não virou um segundo diálogo.
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("Equipe"), "Suporte");
    await user.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(members.createLabel).toHaveBeenCalledWith("Suporte", null));
    // Já volta escolhida, para ser usada no personagem que está sendo criado.
    await waitFor(() => expect(screen.getByRole("button", { name: /Etiqueta/ })).toHaveTextContent("Suporte"));
  });

  it("renomear troca o nome na lista, sem sair do cadastro", async () => {
    const user = userEvent.setup();
    members.renameLabel.mockResolvedValue({ id: "lab-1", name: "Equipe VNH" });
    abrirCadastro();
    await abrirLista(user);
    await editar(user, "Equipe");
    const campo = screen.getByPlaceholderText("Equipe");
    await user.clear(campo);
    await user.type(campo, "Equipe VNH");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(members.renameLabel).toHaveBeenCalledWith("lab-1", { name: "Equipe VNH", color: null }));
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
  });

  it("excluir avisa quantos personagens deixam de exibir a etiqueta, e confirma ali mesmo", async () => {
    const user = userEvent.setup();
    members.labels.mockResolvedValue([{ id: "lab-1", name: "Equipe", personas_count: 3 }]);
    members.deleteLabel.mockResolvedValue(undefined);
    abrirCadastro();
    await abrirLista(user);
    await editar(user, "Equipe");
    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    // O número informa, não promete exatidão — e a palavra é Excluir, que é o que acontece na tela.
    expect(screen.getByText("3 personagens usam esta etiqueta e deixam de exibi-la.")).toBeInTheDocument();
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
    expect(await screen.findByText("Nenhuma etiqueta ainda")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nova" })).toBeInTheDocument();
    // Sem etiqueta nenhuma não há o que editar: o interruptor de modo nem aparece.
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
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
    await abrirNova(user);
    await user.type(screen.getByPlaceholderText("Equipe"), "equipe");
    await user.click(screen.getByRole("button", { name: "Criar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma etiqueta com esse nome.");
  });

  it("sem a rota no servidor, diz isso em vez de mandar tentar de novo", async () => {
    const user = userEvent.setup();
    members.createLabel.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404 }));
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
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
    await editar(user, "Equipe");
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
    await editar(user, "Equipe");
    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(members.deleteLabel).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a cor escolhida vai junto, e o chip sai pintado", async () => {
    const user = userEvent.setup();
    members.createLabel.mockResolvedValue({ id: "lab-2", name: "Suporte", color: "green" });
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
    await user.type(screen.getByPlaceholderText("Equipe"), "Suporte");
    await user.click(screen.getByRole("radio", { name: "Verde" }));
    await user.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(members.createLabel).toHaveBeenCalledWith("Suporte", "green"));
    // O par de cor entra por variável CSS; o cinza de antes continua sendo a reserva.
    const chip = await screen.findByText("Suporte", { selector: ".adm-com-chip" });
    expect(chip.getAttribute("style")).toContain("--chip-bg");
  });

  it("etiqueta sem cor continua com o chip cinza, sem estilo nenhum", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await user.click(await screen.findByRole("button", { name: /Equipe/ }));
    const chip = await screen.findByText("Equipe", { selector: ".adm-com-chip" });
    // Nada de `--chip-bg`: as etiquetas criadas antes desta mudança não ganham cor sozinhas.
    expect(chip.getAttribute("style") ?? "").not.toContain("--chip-bg");
  });

  it("as cores são rádios: dá para andar entre elas pelo teclado", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
    // Seis cores mais "Sem cor", que é o padrão de quem não escolhe.
    expect(screen.getAllByRole("radio")).toHaveLength(7);
    expect(screen.getByRole("radio", { name: "Sem cor" })).toBeChecked();
  });

  it("API sem a cor ainda: diz que só a cor falhou, não que a etiqueta falhou", async () => {
    const user = userEvent.setup();
    members.createLabel.mockRejectedValue(
      Object.assign(new Error("property color should not exist"), { status: 400, message: "property color should not exist" }),
    );
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
    await user.type(screen.getByPlaceholderText("Equipe"), "Suporte");
    await user.click(screen.getByRole("radio", { name: "Verde" }));
    await user.click(screen.getByRole("button", { name: "Criar" }));

    const aviso = await screen.findByRole("alert");
    // O 400 recusa a requisição inteira: a etiqueta NÃO nasce em cinza, não nasce nada. Dizer
    // "só a cor falhou" faria o administrador fechar o diálogo achando que deu certo.
    expect(aviso).toHaveTextContent("Nada foi salvo");
    expect(aviso).toHaveTextContent("Sem cor");
    // E o que ele digitou continua lá, para salvar de novo sem redigitar.
    expect(screen.getByPlaceholderText("Equipe")).toHaveValue("Suporte");
  });

  it("cor inválida não vira 'espere o deploy': a rota existe, o valor é que não serve", async () => {
    const user = userEvent.setup();
    // O 400 do ValidationPipe NOMEIA o campo, então a mensagem contém "color" sem ser o campo
    // desconhecido. Procurar só a palavra confundiria os dois.
    members.createLabel.mockRejectedValue(
      Object.assign(new Error("Cor inválida."), { status: 400, message: "color: Cor inválida." }),
    );
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
    await user.type(screen.getByPlaceholderText("Equipe"), "Suporte");
    await user.click(screen.getByRole("button", { name: "Criar" }));

    const aviso = await screen.findByRole("alert");
    expect(aviso).not.toHaveTextContent("Nada foi salvo");
    expect(aviso).toHaveTextContent("Cor inválida.");
  });

  it("fechar o editor devolve o foco à etiqueta, em vez de largá-lo no vazio", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await editar(user, "Equipe");
    // O rodapé do cadastro também tem um "Cancelar": este é o do editor da etiqueta.
    const acoes = document.querySelector(".adm-com-lab-acoes") as HTMLElement;
    await user.click(within(acoes).getByRole("button", { name: "Cancelar" }));

    // Sem isto o foco cai no <body> e o Tab seguinte recomeça do topo da página, fora do diálogo.
    await waitFor(() => expect(screen.getByRole("button", { name: "Editar Equipe" })).toHaveFocus());
  });

  it("em modo editar, o chip aberto fica marcado — dá para ver qual é", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await editar(user, "Equipe");
    expect(screen.getByRole("button", { name: "Editar Equipe" })).toHaveAttribute("aria-pressed", "true");
  });

  it("nome que já está na lista nem chega ao servidor", async () => {
    const user = userEvent.setup();
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
    await user.type(screen.getByPlaceholderText("Equipe"), "Equipe");
    await user.click(screen.getByRole("button", { name: "Criar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Já existe uma etiqueta com esse nome.");
    // O ponto não é a mensagem: é que a requisição condenada não sai. Hoje ela volta 500, e o
    // administrador leria "Tente novamente" e tentaria para sempre.
    expect(members.createLabel).not.toHaveBeenCalled();
  });

  it("nome parecido mas diferente vai para o servidor: a regra de acento é dele, não minha", async () => {
    const user = userEvent.setup();
    members.createLabel.mockResolvedValue({ id: "lab-9", name: "equipe", color: null });
    abrirCadastro();
    await abrirLista(user);
    await abrirNova(user);
    await user.type(screen.getByPlaceholderText("Equipe"), "equipe");
    await user.click(screen.getByRole("button", { name: "Criar" }));

    // "equipe" não é "Equipe" letra por letra. Barrar aqui seria eu inventar uma regra do servidor.
    await waitFor(() => expect(members.createLabel).toHaveBeenCalledWith("equipe", null));
  });
});

