/**
 * Playlists de aulas (aba "Conteúdos" do app).
 *
 * O QUE PRECISA FUNCIONAR: listar com a contagem de aulas; criar; arquivar e reativar pelo mesmo `active`; excluir
 * avisando que as AULAS não são excluídas; reordenar mandando a ORDEM FINAL INTEIRA.
 * O QUE NÃO PODE ACONTECER: arquivar pedir confirmação de coisa definitiva; reordenar mandar um movimento em vez da
 * ordem; a playlist arquivada sumir da tela (quem arquivou precisa achar para voltar).
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGet: vi.fn(),
  adminGetEnvelope: vi.fn(),
  adminPostPlain: vi.fn(),
  adminPatchPlain: vi.fn(),
  adminDelete: vi.fn(),
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminGet: mocks.adminGet,
  adminGetEnvelope: mocks.adminGetEnvelope,
  adminPostPlain: mocks.adminPostPlain,
  adminPatchPlain: mocks.adminPatchPlain,
  adminDelete: mocks.adminDelete,
}));

// o `adminToast` do kit é quem fala com o `sonner`: o aviso chega lá com o texto já montado
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";

import type { CommunityPlaylist } from "@/shared/community-content.types";

import { renderRoutes } from "../../users/admin-users-test-utils";
import { CommunityPlaylists } from "./playlists-tab";

const BASE: CommunityPlaylist = {
  id: "p1",
  title: "Primeiros passos",
  description: null,
  cover_url: "https://cdn.test/capa.jpg",
  position: 0,
  active: true,
  lessons_count: 3,
  created_at: "2026-12-01T12:00:00.000Z",
  updated_at: "2026-12-01T12:00:00.000Z",
};
const SEGUNDA: CommunityPlaylist = { ...BASE, id: "p2", title: "Indo além", position: 1, lessons_count: 0 };
const TERCEIRA: CommunityPlaylist = { ...BASE, id: "p3", title: "Arquivada antiga", position: 2, active: false, lessons_count: 1 };

function render() {
  return renderRoutes([{ path: "/", component: CommunityPlaylists }], "/");
}

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.adminGet.mockResolvedValue([BASE, SEGUNDA, TERCEIRA]);
  mocks.adminPatchPlain.mockResolvedValue(undefined);
  mocks.adminPostPlain.mockResolvedValue(BASE);
  mocks.adminDelete.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("lista", () => {
  it("mostra a contagem de aulas, e vazia não é “0 aulas”", async () => {
    render();
    expect(await screen.findByText("Primeiros passos")).toBeInTheDocument();
    expect(screen.getByText("3 aulas")).toBeInTheDocument();
    // Playlist sem aula nenhuma: a frase diz isso, em vez de um número solto.
    expect(screen.getByText("Nenhuma aula")).toBeInTheDocument();
    expect(screen.getByText("1 aula")).toBeInTheDocument();
  });

  it("a arquivada continua na tela, marcada, e oferece Reativar", async () => {
    render();
    expect(await screen.findByText("Arquivada antiga")).toBeInTheDocument();
    expect(screen.getByText("Arquivada")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ações de “Arquivada antiga”" }));
    expect(await screen.findByRole("menuitem", { name: "Reativar" })).toBeInTheDocument();
  });

  it("sem nenhuma playlist, explica o que o app faz", async () => {
    mocks.adminGet.mockResolvedValue([]);
    render();
    expect(await screen.findByText("Nenhuma playlist criada")).toBeInTheDocument();
  });

  it("falhou a lista: mostra o erro e deixa tentar de novo", async () => {
    mocks.adminGet.mockRejectedValue(new Error("falhou"));
    render();
    expect(await screen.findByRole("button", { name: /tentar de novo/i })).toBeInTheDocument();
  });
});

describe("ordem", () => {
  it("manda a ordem final inteira, não o movimento", async () => {
    render();
    await screen.findByText("Primeiros passos");
    await userEvent.click(screen.getByRole("button", { name: "Mover “Indo além” para trás" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalled());
    const [path, body] = mocks.adminPatchPlain.mock.calls[0];
    expect(path).toBe("/admin/community/playlists/reorder");
    expect(body).toEqual({ ids: ["p2", "p1", "p3"] });
  });

  it("nas pontas, não há para onde ir", async () => {
    render();
    await screen.findByText("Primeiros passos");
    expect(screen.getByRole("button", { name: "Mover “Primeiros passos” para trás" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Mover “Arquivada antiga” para frente" })).toBeDisabled();
  });
});

describe("arquivar e excluir", () => {
  it("arquivar desliga, com palavra de coisa reversível", async () => {
    render();
    await screen.findByText("Primeiros passos");
    await userEvent.click(screen.getByRole("button", { name: "Ações de “Primeiros passos”" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Arquivar" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/continua aqui/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/reativar quando quiser/i)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Arquivar" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/community/playlists/p1", { active: false }));
  });

  it("reativar liga de volta, pela mesma rota", async () => {
    render();
    await screen.findByText("Arquivada antiga");
    await userEvent.click(screen.getByRole("button", { name: "Ações de “Arquivada antiga”" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Reativar" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reativar" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/community/playlists/p3", { active: true }));
  });

  it("excluir avisa que as AULAS não vão junto, e aponta o Arquivar", async () => {
    render();
    await screen.findByText("Primeiros passos");
    await userEvent.click(screen.getByRole("button", { name: "Ações de “Primeiros passos”" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    // Perigoso ganha `alertdialog` do kit; arquivar, que volta atrás, fica em `dialog`. A diferença é proposital.
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/aulas NÃO são excluídas/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/use Arquivar/i)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Excluir playlist" }));
    await waitFor(() => expect(mocks.adminDelete).toHaveBeenCalledWith("/admin/community/playlists/p1"));
  });

  it("falhou o excluir: o erro fica no diálogo, que não se fecha sozinho", async () => {
    mocks.adminDelete.mockRejectedValue(new Error("falhou"));
    render();
    await screen.findByText("Primeiros passos");
    await userEvent.click(screen.getByRole("button", { name: "Ações de “Primeiros passos”" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Excluir" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Excluir playlist" }));
    expect(await within(dialog).findByText(/Não foi possível excluir a playlist/i)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("criar", () => {
  it("manda título, descrição e capa; recusa sem título", async () => {
    render();
    await screen.findByText("Primeiros passos");
    await userEvent.click(screen.getByRole("button", { name: "Nova playlist" }));
    const dialog = await screen.findByRole("dialog");
    // Sem título, não sai nada.
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await within(dialog).findByText("Informe o título.")).toBeInTheDocument();
    expect(mocks.adminPostPlain).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText("Título"), "Trilha nova");
    await userEvent.type(within(dialog).getByLabelText(/Descrição/), "Para quem está começando");
    await userEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/community/playlists", {
        title: "Trilha nova",
        description: "Para quem está começando",
        cover_url: null,
      }),
    );
  });
});

describe("a trilha", () => {
  const AULA = {
    id: "a1",
    title: "Como gravar",
    description: null,
    thumbnail_url: "https://cdn.test/a1.jpg",
    video_url: "https://cdn.test/a1.mp4",
    points_cost: 0,
    duration_seconds: 100,
    category: null,
    instructor_id: null,
    created_at: "2026-12-01T12:00:00.000Z",
  };
  const AULA2 = { ...AULA, id: "a2", title: "Luz e som" };
  const FORA = { ...AULA, id: "a3", title: "Aula de fora" };

  beforeEach(() => {
    mocks.adminGetEnvelope.mockImplementation(async (path: string) =>
      path.includes("/lessons") && path.includes("playlists")
        ? { data: [{ ...AULA, position: 0 }, { ...AULA2, position: 1 }], meta: { playlist_id: "p1", total: 2 } }
        : { data: [AULA, AULA2, FORA], meta: undefined },
    );
  });

  async function abrir() {
    render();
    await screen.findByText("Primeiros passos");
    await userEvent.click(screen.getAllByRole("button", { name: "3 aulas" })[0]);
    return screen.findByRole("dialog");
  }

  it("mostra as aulas na ordem, e só oferece as que ainda não estão", async () => {
    const dialog = await abrir();
    const dentro = within(dialog).getByRole("list", { name: "Aulas da playlist" });
    expect(within(dentro).getAllByRole("listitem")).toHaveLength(2);
    const podem = within(dialog).getByRole("list", { name: "Aulas que podem entrar" });
    // "Como gravar" e "Luz e som" já estão dentro: só sobra a de fora.
    expect(within(podem).getAllByRole("listitem")).toHaveLength(1);
    expect(within(podem).getByText("Aula de fora")).toBeInTheDocument();
  });

  it("reordenar manda a ordem final das aulas, pela rota da playlist", async () => {
    const dialog = await abrir();
    await userEvent.click(within(dialog).getByRole("button", { name: "Mover “Luz e som” para cima" }));
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalled());
    expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/community/playlists/p1/lessons/reorder", { lesson_ids: ["a2", "a1"] });
  });

  it("pôr uma aula manda só o id dela", async () => {
    const dialog = await abrir();
    await userEvent.click(within(dialog).getByRole("button", { name: "Pôr “Aula de fora” na playlist" }));
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/community/playlists/p1/lessons", { lesson_id: "a3" }));
  });

  it("remover tira da playlist e diz que a aula continua existindo", async () => {
    const dialog = await abrir();
    await userEvent.click(within(dialog).getByRole("button", { name: "Remover “Como gravar” da playlist" }));
    await waitFor(() => expect(mocks.adminDelete).toHaveBeenCalledWith("/admin/community/playlists/p1/lessons/a1"));
    // O aviso tem de dizer que a aula NÃO foi excluída: é a diferença entre Remover e Excluir.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("continua na aba Aulas"), expect.anything()));
  });

  it("a busca filtra as aulas que podem entrar, e o vazio fala da busca", async () => {
    const dialog = await abrir();
    await userEvent.type(within(dialog).getByLabelText("Buscar aulas"), "fora");
    // "Aula de fora" é a única que não está na playlist e casa com o texto.
    await waitFor(() => expect(within(dialog).getByText("Aula de fora")).toBeInTheDocument());

    await userEvent.clear(within(dialog).getByLabelText("Buscar aulas"));
    await userEvent.type(within(dialog).getByLabelText("Buscar aulas"), "xilofone");
    expect(await within(dialog).findByText("Nenhuma aula com esse título")).toBeInTheDocument();
    expect(within(dialog).getByText("Tente outra busca.")).toBeInTheDocument();
  });

  it("playlist sem aula nenhuma convida a escolher a primeira", async () => {
    mocks.adminGetEnvelope.mockImplementation(async (path: string) =>
      path.includes("playlists") ? { data: [], meta: { playlist_id: "p1", total: 0 } } : { data: [AULA], meta: undefined },
    );
    const dialog = await abrir();
    expect(within(dialog).getByText("Nenhuma aula na playlist")).toBeInTheDocument();
  });
});
