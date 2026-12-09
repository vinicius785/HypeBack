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
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/shared/services/community-posts", () => ({
  listCommunityPosts: posts.list,
  deleteCommunityPost: posts.remove,
  listPostComments: posts.comments,
  listPostCommentReplies: posts.replies,
  deletePostComment: posts.removeComment,
  // O composer vive dentro do feed agora, então o mock precisa do que ele importa.
  createCommunityPost: posts.create,
  POST_CONTENT_MAX: 2000,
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

  it("sem comentário, a contagem não vira botão", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ comments_count: 0 })]));
    renderFeed();

    await screen.findByText("Gravei um vídeo novo hoje!");
    expect(screen.getByText("0 comentários")).toBeInTheDocument();
    // botão que abre o vazio promete o que não existe
    expect(screen.queryByRole("button", { name: /comentários da publicação/ })).not.toBeInTheDocument();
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
