import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posts = vi.hoisted(() => ({ list: vi.fn(), remove: vi.fn(), create: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/shared/services/community-posts", () => ({
  listCommunityPosts: posts.list,
  deleteCommunityPost: posts.remove,
  // O composer vive dentro do feed agora, então o mock precisa do que ele importa.
  createCommunityPost: posts.create,
  POST_CONTENT_MAX: 2000,
}));
vi.mock("sonner", () => ({ toast: toasts }));

import { renderAdminRoute, stubRoute } from "@/test/render-admin-route";

import { CommunityFeed } from "./community-feed";
import { GROUP_REF, makePost, postPage } from "./community-fixtures";

const NOW = new Date("2026-11-02T14:00:00.000Z");

function renderFeed() {
  return renderAdminRoute([{ path: "/admin/groups", component: CommunityFeed }, stubRoute("/admin/groups/$groupId")], "/admin/groups");
}

function lastQuery(): Record<string, unknown> {
  return posts.list.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  posts.list.mockReset();
  posts.remove.mockReset();
  toasts.success.mockReset();
  toasts.error.mockReset();
  posts.list.mockResolvedValue(postPage([makePost()]));
  posts.remove.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CommunityFeed: a lista", () => {
  it("mostra a publicação com autor, quando foi feita, texto, curtidas e comentários", async () => {
    renderFeed();

    const item = (await screen.findByText("Gravei um vídeo novo hoje!")).closest("li") as HTMLElement;
    expect(within(item).getByText("Marina Alves")).toBeInTheDocument();
    expect(within(item).getByText(/há 2 horas/)).toBeInTheDocument();
    // Curtidas e comentários com a palavra visível ao lado do número.
    expect(within(item).getByText("12 curtidas")).toBeInTheDocument();
    expect(within(item).getByText("3 comentários")).toBeInTheDocument();
  });

  it("começa por todas as publicações, sem filtro de grupo nem de busca", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    expect(lastQuery()).toMatchObject({ group: "all", search: undefined, cursor: null, limit: 20 });
    expect(screen.getByRole("combobox", { name: "Origem das publicações" })).toHaveValue("all");
  });

  it("no singular: 1 curtida, 1 comentário", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ likes_count: 1, comments_count: 1 })]));
    renderFeed();

    expect(await screen.findByText("1 curtida")).toBeInTheDocument();
    expect(screen.getByText("1 comentário")).toBeInTheDocument();
  });

  it("publicação de grupo traz o nome do grupo, que leva ao grupo; a de fora de grupos não traz etiqueta", async () => {
    posts.list.mockResolvedValue(
      postPage([
        makePost({ id: "p-grupo", content: "Dica de look", group: GROUP_REF }),
        makePost({ id: "p-geral", content: "Bom dia, pessoal" }),
      ]),
    );
    renderFeed();

    const withGroup = (await screen.findByText("Dica de look")).closest("li") as HTMLElement;
    const link = within(withGroup).getByRole("link", { name: "Moda e Estilo" });
    expect(link).toHaveAttribute("href", "/admin/groups/g-moda");

    const withoutGroup = screen.getByText("Bom dia, pessoal").closest("li") as HTMLElement;
    expect(within(withoutGroup).queryByRole("link")).not.toBeInTheDocument();
  });

  it("vídeo aparece com player; quando o post traz vídeo e imagem, o vídeo ganha", async () => {
    posts.list.mockResolvedValue(
      postPage([
        makePost({
          video_url: "https://cdn.test/post.mp4",
          video_thumbnail_url: "https://cdn.test/poster.jpg",
          image_url: "https://cdn.test/post.jpg",
        }),
      ]),
    );
    renderFeed();

    const video = await screen.findByLabelText("Vídeo da publicação");
    expect(video).toHaveAttribute("src", "https://cdn.test/post.mp4");
    expect(video).toHaveAttribute("poster", "https://cdn.test/poster.jpg");
    // A lista pode ter dezenas de vídeos: nenhum baixa nada até a pessoa dar o play.
    expect(video).toHaveAttribute("preload", "none");
    expect(screen.queryByAltText("Imagem da publicação")).not.toBeInTheDocument();
  });

  it("vídeo sem capa carrega o primeiro quadro (metadata), para não aparecer um retângulo preto", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ video_url: "https://cdn.test/post.mp4", video_thumbnail_url: null })]));
    renderFeed();

    const video = await screen.findByLabelText("Vídeo da publicação");
    expect(video).not.toHaveAttribute("poster");
    expect(video).toHaveAttribute("preload", "metadata");
  });

  it("imagem aparece quando não há vídeo", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ image_url: "https://cdn.test/post.jpg" })]));
    renderFeed();

    expect(await screen.findByAltText("Imagem da publicação")).toHaveAttribute("src", "https://cdn.test/post.jpg");
    expect(screen.queryByLabelText("Vídeo da publicação")).not.toBeInTheDocument();
  });

  it("publicação só com mídia (sem texto) não deixa um parágrafo vazio", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ content: "", image_url: "https://cdn.test/post.jpg" })]));
    const { container } = renderFeed();

    await screen.findByAltText("Imagem da publicação");
    expect(container.querySelector(".adm-com-text")).toBeNull();
  });

  it("a mesma publicação em duas páginas aparece uma vez só", async () => {
    posts.list
      .mockResolvedValueOnce(postPage([makePost({ id: "p1" }), makePost({ id: "p2", content: "Segunda" })], "c1"))
      .mockResolvedValueOnce(postPage([makePost({ id: "p2", content: "Segunda" }), makePost({ id: "p3", content: "Terceira" })]));
    renderFeed();

    await screen.findByText("Segunda");
    await userEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByText("Terceira");

    expect(screen.getAllByText("Segunda")).toHaveLength(1);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("CommunityFeed: o nome leva à ficha", () => {
  it("com id de conta, o nome vira link para a ficha do criador", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ author: { id: "5350", name: "Ludmila Moriya", avatar_url: null } })]));
    renderFeed();
    const link = await screen.findByRole("link", { name: "Ludmila Moriya" });
    expect(link).toHaveAttribute("href", expect.stringContaining("/admin/users/5350"));
  });

  it("id que a ficha não aceita fica texto: nome não leva a beco sem saída", async () => {
    // a fixture usa "u1", que não é id de conta; a ficha responderia "Usuário não encontrado"
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");
    expect(screen.getByText("Marina Alves")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Marina Alves" })).toBeNull();
  });
});

describe("CommunityFeed: endereços no texto", () => {
  it("o endereço vira link que abre em outra aba, sem `opener`", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ content: "me segue https://www.instagram.com/lari.okoinski aqui" })]));
    renderFeed();
    const link = await screen.findByRole("link", { name: "https://www.instagram.com/lari.okoinski" });
    expect(link).toHaveAttribute("href", "https://www.instagram.com/lari.okoinski");
    expect(link).toHaveAttribute("target", "_blank");
    // sem `opener` a página aberta não mexe nesta; `nofollow` não empresta a reputação do Backoffice
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
  });

  // Estes dois NÃO quebram se o `linkify` for desfeito — sem link nenhum na tela, os dois `queryByRole`
  // devolvem `null` do mesmo jeito. São guarda contra uma implementação ingênua FUTURA (um regex que
  // linkifique `javascript:`), não prova de que a mudança de hoje está lá. Quem prova isso é o teste acima.
  // A rejeição de esquema do próprio `linkify` já tem teste em `flow.test.ts`.
  it("esquema que não é http(s) continua texto: não vira link clicável", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ content: "olha javascript:alert(1) isso" })]));
    renderFeed();
    await screen.findByText(/olha/);
    expect(screen.queryByRole("link", { name: /javascript/ })).toBeNull();
  });

  it("post sem endereço nenhum não ganha link", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");
    expect(screen.queryByRole("link", { name: /^https?:/ })).toBeNull();
  });
});

describe("CommunityFeed: post comprido", () => {
  const LONGO = "a".repeat(400);
  // o controle se repete a cada publicação, então o nome acessível diz de quem ela é — como o Remover ao lado
  const VER_TUDO = "Ver tudo da publicação de Marina Alves";
  const VER_MENOS = "Ver menos da publicação de Marina Alves";

  it("post comprido abre cortado e o 'Ver tudo' solta o texto", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ content: LONGO })]));
    renderFeed();

    const texto = await screen.findByText(LONGO);
    // o corte é do CSS; o que a tela guarda são as classes que o ligam (`cut`) e o desarmam (`open`)
    expect(texto).toHaveClass("cut");
    expect(texto).not.toHaveClass("open");

    const abrir = screen.getByRole("button", { name: VER_TUDO });
    expect(abrir).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(abrir);
    expect(screen.getByText(LONGO)).toHaveClass("open");

    const fechar = screen.getByRole("button", { name: VER_MENOS });
    expect(fechar).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(fechar);
    expect(screen.getByText(LONGO)).not.toHaveClass("open");
  });

  it("post curto não ganha corte nem controle: nada fica escondido sem saída", async () => {
    renderFeed();
    const texto = await screen.findByText("Gravei um vídeo novo hoje!");
    // corte e controle presos à mesma condição: sem botão, sem corte — em largura nenhuma
    expect(texto).not.toHaveClass("cut");
    expect(screen.queryByRole("button", { name: /^Ver (tudo|menos) da publicação/ })).toBeNull();
  });

  it("muita quebra de linha também conta como comprido, mesmo com pouco texto", async () => {
    const escada = "um\ndois\ntrês\nquatro\ncinco";
    posts.list.mockResolvedValue(postPage([makePost({ content: escada })]));
    renderFeed();
    expect(await screen.findByText(/um/)).toHaveClass("cut");
    expect(screen.getByRole("button", { name: VER_TUDO })).toBeInTheDocument();
  });
});

describe("CommunityFeed: barra e remover por publicação", () => {
  it("o Atualizar é um ícone no fim da barra de filtros e busca o feed de novo", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");
    const before = posts.list.mock.calls.length;

    const refresh = screen.getByRole("button", { name: "Atualizar" });
    expect(refresh.closest(".adm-filters-trail")).not.toBeNull();
    expect(refresh).toHaveTextContent("");
    await userEvent.click(refresh);

    await waitFor(() => expect(posts.list.mock.calls.length).toBeGreaterThan(before));
  });

  it("o Remover de cada publicação é só o ícone, com o nome de quem publicou (e a mesma ação de antes)", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    const button = screen.getByRole("button", { name: "Remover a publicação de Marina Alves" });
    expect(button).toHaveTextContent("");
    expect(button).toHaveAttribute("data-tone", "danger");
  });

  it("o contador da lista conta o que está carregado e some o 'Carregar mais' no fim", async () => {
    posts.list.mockResolvedValue(postPage([makePost({ id: "p1" }), makePost({ id: "p2", content: "Outra" })]));
    renderFeed();

    expect(await screen.findByText("2 publicações carregadas · fim da lista")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });
});

describe("CommunityFeed: filtros e paginação", () => {
  it("'Sem grupo' pede só o que está fora de grupos", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Origem das publicações" }), "Sem grupo");

    await waitFor(() => expect(lastQuery()).toMatchObject({ group: "none" }));
    expect(screen.getByRole("combobox", { name: "Origem das publicações" })).toHaveValue("none");
  });

  it("'Sem grupo' conta como filtro (chip e 'Limpar filtros' voltam a Todas); Todas não", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Origem das publicações" }), "Sem grupo");
    await waitFor(() => expect(lastQuery()).toMatchObject({ group: "none" }));
    expect(screen.getByRole("button", { name: "Remover filtro Origem das publicações: Sem grupo" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));

    await waitFor(() => expect(lastQuery()).toMatchObject({ group: "all" }));
    expect(screen.getByRole("combobox", { name: "Origem das publicações" })).toHaveValue("all");
  });

  it("a busca vai para a API com o texto aparado, e Enter busca na hora", async () => {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar publicações" }), "  viagem  {Enter}");

    await waitFor(() => expect(lastQuery()).toMatchObject({ search: "viagem" }));
  });

  it("busca sem resultado diz o que foi buscado e 'Limpar busca' volta à lista", async () => {
    posts.list.mockImplementation(async (params: { search?: string }) =>
      postPage(params.search ? [] : [makePost()]),
    );
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar publicações" }), "xyz{Enter}");

    const empty = (await screen.findByText("Nenhuma publicação encontrada")).closest('[role="status"]') as HTMLElement;
    expect(within(empty).getByText("Nenhuma publicação encontrada")).toBeInTheDocument();
    expect(within(empty).getByText(/com “xyz”/)).toBeInTheDocument();

    // O campo de busca também tem um "Limpar busca" (o ×): o do estado vazio é o que fica junto da mensagem.
    await userEvent.click(within(empty).getByRole("button", { name: "Limpar busca" }));

    expect(await screen.findByText("Gravei um vídeo novo hoje!")).toBeInTheDocument();
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: undefined }));
  });

  it("'Carregar mais' pede a página seguinte pelo cursor e some quando não há mais", async () => {
    posts.list
      .mockResolvedValueOnce(postPage([makePost({ id: "p1" })], "cursor-1"))
      .mockResolvedValueOnce(postPage([makePost({ id: "p2", content: "Mais antiga" })]));
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    await userEvent.click(screen.getByRole("button", { name: "Carregar mais" }));

    expect(await screen.findByText("Mais antiga")).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ cursor: "cursor-1" });
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });
});

describe("CommunityFeed: quem publicou", () => {
  it("personagem leva a etiqueta; o selo sozinho não o separaria de um criador", async () => {
    // Personagem sai com `is_verified: true` e `is_persona: true` ao mesmo tempo — é assim que a API
    // responde. Se a etiqueta dependesse do selo, a publicação da plataforma passaria por criador.
    posts.list.mockResolvedValue(
      postPage([
        makePost({ id: "p-persona", content: "Aviso da equipe", author: { id: "u9", name: "Equipe Hype", avatar_url: null, is_verified: true, is_persona: true } }),
        makePost({ id: "p-gente", content: "Gravei hoje", author: { id: "u2", name: "Bruno Lima", avatar_url: null, is_verified: true } }),
      ]),
    );
    renderFeed();

    const daPlataforma = (await screen.findByText("Aviso da equipe")).closest("li") as HTMLElement;
    expect(within(daPlataforma).getByText("Personagem")).toBeInTheDocument();

    const dePessoa = screen.getByText("Gravei hoje").closest("li") as HTMLElement;
    expect(within(dePessoa).queryByText("Personagem")).toBeNull();
  });
});

describe("CommunityFeed: estados", () => {
  it("sem publicações: diz que ainda não há nenhuma", async () => {
    posts.list.mockResolvedValue(postPage([]));
    renderFeed();

    expect(await screen.findByText("Nenhuma publicação ainda")).toBeInTheDocument();
  });

  it("sem publicações fora de grupos: o texto acompanha o filtro", async () => {
    posts.list.mockImplementation(async (params: { group?: string }) => postPage(params.group === "none" ? [] : [makePost()]));
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Origem das publicações" }), "Sem grupo");

    expect(await screen.findByText("Nenhuma publicação fora de grupos")).toBeInTheDocument();
  });

  it("falha ao carregar: mostra o motivo e 'Tentar de novo' busca outra vez", async () => {
    // A consulta tenta de novo sozinha antes de desistir: falha em todas as tentativas.
    posts.list.mockRejectedValue(new Error("Falha ao listar posts (500)"));
    renderFeed();

    expect(await screen.findByText("Não foi possível carregar o feed")).toBeInTheDocument();
    expect(screen.getByText("Falha ao listar posts (500)")).toBeInTheDocument();

    posts.list.mockResolvedValue(postPage([makePost()]));
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByText("Gravei um vídeo novo hoje!")).toBeInTheDocument();
  });

  it("enquanto carrega mostra o esqueleto, sem lista", async () => {
    posts.list.mockReturnValue(new Promise(() => {}));
    renderFeed();

    expect(await screen.findByText("Carregando publicações…")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});

describe("CommunityFeed: remover", () => {
  async function openRemove() {
    renderFeed();
    await screen.findByText("Gravei um vídeo novo hoje!");
    await userEvent.click(screen.getByRole("button", { name: "Remover a publicação de Marina Alves" }));
    return screen.getByRole("alertdialog");
  }

  it("pede confirmação, com quem publicou e o trecho do texto, e não pede motivo", async () => {
    const dialog = await openRemove();

    expect(within(dialog).getByText("Remover esta publicação?")).toBeInTheDocument();
    expect(within(dialog).getByText("Publicação de Marina Alves")).toBeInTheDocument();
    expect(within(dialog).getByText("Gravei um vídeo novo hoje!")).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    expect(posts.remove).not.toHaveBeenCalled();
    // Texto da confirmação: direto, e sem falar do "backoffice".
    expect(within(dialog).getByText(/Esta ação não pode ser desfeita\./)).toBeInTheDocument();
    expect(within(dialog).queryByText(/backoffice/i)).not.toBeInTheDocument();
  });

  it("cancelar não remove nada", async () => {
    const dialog = await openRemove();

    await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(posts.remove).not.toHaveBeenCalled();
  });

  it("confirmar remove a publicação, avisa e recarrega o feed", async () => {
    const dialog = await openRemove();
    const loadsBefore = posts.list.mock.calls.length;
    posts.list.mockResolvedValue(postPage([]));

    await userEvent.click(within(dialog).getByRole("button", { name: "Remover" }));

    await waitFor(() => expect(posts.remove).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith("Publicação removida", expect.anything()));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Nenhuma publicação ainda")).toBeInTheDocument();
    expect(posts.list.mock.calls.length).toBeGreaterThan(loadsBefore);
  });

  it("se a remoção falha, o diálogo continua aberto com a mensagem do servidor", async () => {
    posts.remove.mockRejectedValue(new Error("Post not found"));
    const dialog = await openRemove();

    await userEvent.click(within(dialog).getByRole("button", { name: "Remover" }));

    expect(await within(screen.getByRole("alertdialog")).findByText("Post not found")).toBeInTheDocument();
    expect(toasts.success).not.toHaveBeenCalled();
    expect(screen.getByText("Gravei um vídeo novo hoje!", { selector: ".adm-com-text" })).toBeInTheDocument();
  });
});
