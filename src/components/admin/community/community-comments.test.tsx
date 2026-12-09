/**
 * Os comentários dentro do feed: só buscam quando o moderador abre, mostram quem
 * escreveu, abrem as respostas fio a fio e removem com confirmação.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posts = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  comments: vi.fn(),
  replies: vi.fn(),
  removeComment: vi.fn(),
  create: vi.fn(),
  createComment: vi.fn(),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const members = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("@/shared/services/community-posts", () => ({
  listCommunityPosts: posts.list,
  deleteCommunityPost: posts.remove,
  listPostComments: posts.comments,
  listPostCommentReplies: posts.replies,
  deletePostComment: posts.removeComment,
  // O composer vive dentro do feed agora, então o mock precisa do que ele importa.
  createCommunityPost: posts.create,
  POST_CONTENT_MAX: 2000,
  // Comentar e responder pelo painel.
  createPostComment: posts.createComment,
  COMMENT_CONTENT_MAX: 500,
}));
vi.mock("@/shared/services/community-members", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  listCommunityMembers: members.list,
}));
vi.mock("sonner", () => ({ toast: toasts }));

import { renderAdminRoute, stubRoute } from "@/test/render-admin-route";

import { CommunityFeed } from "./community-feed";
import { commentPage, makeComment, makePost, postPage } from "./community-fixtures";

const NOW = new Date("2026-11-02T14:00:00.000Z");

function renderFeed() {
  return renderAdminRoute(
    [{ path: "/admin/groups", component: CommunityFeed }, stubRoute("/admin/groups/$groupId")],
    "/admin/groups",
  );
}

/** Abre os comentários da publicação clicando na contagem. */
async function openComments(user: ReturnType<typeof userEvent.setup>) {
  const toggle = await screen.findByRole("button", { name: /Ver os comentários da publicação de Marina Alves/ });
  await user.click(toggle);
  return toggle;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  Object.values(posts).forEach((m) => m.mockReset());
  toasts.success.mockReset();
  toasts.error.mockReset();
  posts.list.mockResolvedValue(postPage([makePost()]));
  posts.comments.mockResolvedValue(commentPage([makeComment()]));
  posts.replies.mockResolvedValue(commentPage([]));
  posts.removeComment.mockResolvedValue(undefined);
  members.list.mockReset();
  members.list.mockResolvedValue({
    items: [
      { id: "10", name: "Equipe Hype", username: "equipe", avatar_url: null, is_persona: false, is_official: true },
    ],
    meta: { page: 1, per_page: 20, total: 1, total_pages: 1 },
  });
  posts.createComment.mockResolvedValue(makeComment({ id: "novo", content: "Obrigado!" }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("comentários no feed", () => {
  it("não busca comentário nenhum enquanto o moderador não abre", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");
    // 20 publicações por página: buscar tudo de antemão seriam 20 idas para ler, no máximo, uma.
    expect(posts.comments).not.toHaveBeenCalled();
  });

  it("abre na contagem e mostra quem escreveu e o que escreveu", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    expect(await screen.findByText("Ficou ótimo!")).toBeInTheDocument();
    expect(screen.getByText("Bruno Lima")).toBeInTheDocument();
    await waitFor(() => expect(posts.comments).toHaveBeenCalledWith("p1", expect.anything()));
  });

  it("o nome de quem comentou leva à ficha", async () => {
    // mesma guarda do feed: só id de conta vira link, senão a ficha responde "não encontrado"
    posts.comments.mockResolvedValue(
      commentPage([makeComment({ author: { id: "5350", name: "Ludmila Moriya", avatar_url: null } })]),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    const link = await screen.findByRole("link", { name: "Ludmila Moriya" });
    expect(link).toHaveAttribute("href", expect.stringContaining("/admin/users/5350"));
  });

  it("id que a ficha não aceita fica texto, como no feed", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    expect(await screen.findByText("Bruno Lima")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bruno Lima" })).toBeNull();
  });

  it("sem comentário, a contagem abre o painel — é lá que se escreve o primeiro", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ comments_count: 0 })]));
    posts.comments.mockResolvedValue(commentPage([]));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();

    // Este teste já afirmou o contrário, e estava certo: enquanto o painel só LIA, abrir o vazio
    // prometia o que não existe. Virou defeito no dia em que o painel passou a ser também onde se
    // comenta — a publicação sem nenhum comentário é justamente a que precisa receber o primeiro,
    // e era a única em que não dava para escrever.
    const botao = await screen.findByRole("button", { name: "Comentar na publicação de Marina Alves" });
    expect(screen.getByText("0 comentários")).toBeInTheDocument();
    await user.click(botao);

    expect(await screen.findByRole("region", { name: "Comentar nesta publicação" })).toBeInTheDocument();
  });

  it("as respostas só são buscadas quando o fio é aberto", async () => {
    posts.comments.mockResolvedValue(commentPage([makeComment({ replies_count: 2 })]));
    posts.replies.mockResolvedValue(commentPage([makeComment({ id: "c2", parent_id: "c1", content: "Concordo" })]));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    await screen.findByText("Ficou ótimo!");
    expect(posts.replies).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Ver 2 respostas" }));
    expect(await screen.findByText("Concordo")).toBeInTheDocument();
  });

  it("remover um comentário pede confirmação e avisa que as respostas vão junto", async () => {
    posts.comments.mockResolvedValue(commentPage([makeComment({ replies_count: 2 })]));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    await user.click(await screen.findByRole("button", { name: "Remover o comentário de Bruno Lima" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/respostas deste comentário também saem do ar/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Remover" }));
    await waitFor(() => expect(posts.removeComment).toHaveBeenCalledWith("p1", "c1"));
    expect(toasts.success).toHaveBeenCalledWith("Comentário removido", expect.anything());
  });

  it("quando a lista vem vazia mas a contagem diz que havia, explica em vez de mostrar vazio mudo", async () => {
    posts.comments.mockResolvedValue(commentPage([]));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    expect(await screen.findByText(/não estão mais disponíveis/)).toBeInTheDocument();
  });

  it("rota que o servidor ainda não tem diz isso, em vez do 'Cannot GET' cru do Express", async () => {
    // o corpo real do 404 traz message: "Cannot GET /api/backoffice/admin/community/posts/…",
    // que não diz nada a um administrador. Visto na tela antes de a rota subir.
    posts.comments.mockRejectedValue(
      Object.assign(new Error("Cannot GET /api/backoffice/admin/community/posts/p1/comments?limit=20"), { status: 404 }),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    expect(await screen.findByText("Os comentários ainda não estão disponíveis no servidor.")).toBeInTheDocument();
    expect(screen.queryByText(/Cannot GET/)).toBeNull();
  });

  it("falha ao carregar não some com a publicação: mostra o erro e deixa tentar de novo", async () => {
    posts.comments.mockRejectedValue(Object.assign(new Error("Falha ao listar comentários (500)"), { status: 500 }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    expect(await screen.findByText(/Não foi possível carregar os comentários/)).toBeInTheDocument();
    expect(screen.getByText("Gravei um vídeo novo hoje!")).toBeInTheDocument();
  });

  it("erro de cliente não é repetido: o moderador vê a falha na hora, não depois de 15s", async () => {
    // Achado no preview antes de a rota existir: com o retry padrão, um 404 ficava ~15s
    // repetindo enquanto a tela dizia "Carregando comentários…". A política do Admin é não
    // repetir 4xx (`use-admin-queries.ts`), e aqui ela vale também.
    posts.comments.mockRejectedValue(Object.assign(new Error("Falha ao listar comentários (404)"), { status: 404 }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    expect(await screen.findByText(/Não foi possível carregar os comentários/)).toBeInTheDocument();
    expect(posts.comments).toHaveBeenCalledTimes(1);
  });

  it("falha de servidor ainda é repetida: 5xx costuma passar sozinho", async () => {
    posts.comments.mockRejectedValue(Object.assign(new Error("Falha ao listar comentários (500)"), { status: 500 }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    await screen.findByText(/Não foi possível carregar os comentários/);
    expect(posts.comments.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("Comentários: quem comentou", () => {
  it("personagem leva a etiqueta no comentário, como na publicação", async () => {
    posts.comments.mockResolvedValue(
      commentPage([
        makeComment({ id: "c-persona", content: "Resposta da equipe", author: { id: "u9", name: "Equipe Hype", avatar_url: null, is_verified: true, is_persona: true } }),
        makeComment({ id: "c-gente", content: "Resposta de alguém", author: { id: "5350", name: "Ludmila Moriya", avatar_url: null, is_verified: true } }),
      ]),
    );
    renderFeed();
    await openComments(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }));

    const daPlataforma = (await screen.findByText("Resposta da equipe")).closest("li") as HTMLElement;
    expect(within(daPlataforma).getByText("Personagem")).toBeInTheDocument();

    const dePessoa = screen.getByText("Resposta de alguém").closest("li") as HTMLElement;
    expect(within(dePessoa).queryByText("Personagem")).toBeNull();
  });
});

describe("comentar pelo Backoffice", () => {
  /**
   * A caixa de comentar do painel. Mirar por aqui e não pelo papel solto é obrigatório: o feed
   * tem a própria caixa de publicar, com seletor e campo de nomes idênticos.
   */
  const areaDeComentar = () => screen.getByRole("region", { name: "Comentar nesta publicação" });

  /** Abre o menu de quem assina do PAINEL e escolhe. A escolha vale para toda resposta também. */
  async function escolheAutor(user: ReturnType<typeof userEvent.setup>) {
    await user.click(within(areaDeComentar()).getByRole("button", { name: /Escolher de qual conta oficial/ }));
    await user.click(await screen.findByRole("option", { name: /Equipe Hype/ }));
  }

  it("sem escolher de quem sai, não envia e diz o que falta — mas deixa escrever", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    // O campo fica vivo de propósito, como na caixa de publicar: bloquear trocaria o texto de
    // ajuda por "Envio indisponível" e impediria até rascunhar antes de escolher a conta.
    const area = within(areaDeComentar());
    await user.type(area.getByRole("textbox", { name: "Mensagem" }), "Rascunho antes de escolher");
    await user.click(area.getByRole("button", { name: "Enviar mensagem" }));

    expect(await area.findByText("Escolha de qual conta o comentário sai.")).toBeInTheDocument();
    expect(posts.createComment).not.toHaveBeenCalled();
  });

  it("comenta na publicação, sem comentário-pai", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);
    await escolheAutor(user);

    const area = within(areaDeComentar());
    await user.type(area.getByRole("textbox", { name: "Mensagem" }), "Obrigado pelo retorno!");
    await user.click(area.getByRole("button", { name: "Enviar mensagem" }));

    await waitFor(() =>
      expect(posts.createComment).toHaveBeenCalledWith({
        postId: "p1",
        content: "Obrigado pelo retorno!",
        authorId: 10,
        parentId: null,
      }),
    );
    expect(toasts.success).toHaveBeenCalledWith("Comentário publicado", expect.anything());
  });

  it("responder um comentário manda o id dele", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);
    await escolheAutor(user);

    await user.click(await screen.findByRole("button", { name: "Responder" }));
    const resposta = within(screen.getByRole("region", { name: "Responder a Bruno Lima" }));
    await user.type(resposta.getByRole("textbox", { name: "Mensagem" }), "Já estamos vendo isso.");
    await user.click(resposta.getByRole("button", { name: "Enviar mensagem" }));

    await waitFor(() => expect(posts.createComment).toHaveBeenCalledWith(expect.objectContaining({ parentId: "c1" })));
    expect(toasts.success).toHaveBeenCalledWith("Resposta publicada", expect.anything());
  });

  it("responder uma RESPOSTA manda o id da resposta, não o da raiz", async () => {
    // O ponto mais sutil do desenho: a API sobe sozinha até a raiz e notifica quem foi de fato
    // respondido. Subir aqui no cliente pareceria igual e avisaria a pessoa errada, sem erro nenhum.
    posts.comments.mockResolvedValue(commentPage([makeComment({ id: "raiz", replies_count: 1 })]));
    posts.replies.mockResolvedValue(
      commentPage([makeComment({ id: "resp7", parent_id: "raiz", content: "Concordo", author: { id: "u9", name: "Caio Souza", avatar_url: null } })]),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);
    await escolheAutor(user);

    await user.click(await screen.findByRole("button", { name: /Ver 1 resposta/ }));
    const responderes = await screen.findAllByRole("button", { name: "Responder" });
    // O último "Responder" é o da resposta, aninhada sob a raiz.
    await user.click(responderes[responderes.length - 1]);

    // A região leva o nome de quem escreveu a RESPOSTA, não o da raiz: já diz em quem se está mirando.
    const resposta = within(screen.getByRole("region", { name: "Responder a Caio Souza" }));
    await user.type(resposta.getByRole("textbox", { name: "Mensagem" }), "Obrigado, Caio.");
    await user.click(resposta.getByRole("button", { name: "Enviar mensagem" }));

    await waitFor(() => expect(posts.createComment).toHaveBeenCalledWith(expect.objectContaining({ parentId: "resp7" })));
  });

  it("abrir outra resposta fecha a anterior: uma caixa por vez", async () => {
    posts.comments.mockResolvedValue(
      commentPage([makeComment({ id: "c1" }), makeComment({ id: "c2", content: "Outro", author: { id: "u3", name: "Dani Reis", avatar_url: null } })]),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);

    const abrir = await screen.findAllByRole("button", { name: "Responder" });
    await user.click(abrir[0]);
    expect(screen.getByRole("region", { name: "Responder a Bruno Lima" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Responder" }));
    // A de Bruno fechou e só a de Dani ficou: uma caixa de resposta por vez no painel.
    expect(screen.queryByRole("region", { name: "Responder a Bruno Lima" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Responder a Dani Reis" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Fechar resposta" })).toHaveLength(1);
  });

  it("depois de responder, as respostas abrem — quem escreveu vê o que escreveu", async () => {
    posts.comments.mockResolvedValue(commentPage([makeComment({ id: "raiz", replies_count: 0 })]));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderFeed();
    await openComments(user);
    await escolheAutor(user);

    await user.click(await screen.findByRole("button", { name: "Responder" }));
    // A resposta entra na lista da RAIZ, porque é lá que a API a pendura.
    posts.replies.mockResolvedValue(commentPage([makeComment({ id: "nova", parent_id: "raiz", content: "Já estamos vendo" })]));
    const resposta = within(screen.getByRole("region", { name: "Responder a Bruno Lima" }));
    await user.type(resposta.getByRole("textbox", { name: "Mensagem" }), "Já estamos vendo");
    await user.click(resposta.getByRole("button", { name: "Enviar mensagem" }));

    expect(await screen.findByText("Já estamos vendo")).toBeInTheDocument();
  });
});
