/**
 * Novidades do app, no Admin.
 *
 * O QUE PRECISA FUNCIONAR: listar versão, contagem e situação; criar com itens na ordem; publicar e
 * despublicar dizendo a verdade; avisar antes de descartar o que foi digitado.
 * O QUE NÃO PODE ACONTECER: mostrar data de publicação numa versão que voltou a rascunho; oferecer
 * publicar versão sem novidade; categorias fixas no código; ação para quem não é administrador.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGet: vi.fn(),
  adminPostPlain: vi.fn(),
  adminPatchPlain: vi.fn(),
  adminDelete: vi.fn(),
  isAdmin: true,
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminGet: mocks.adminGet,
  adminPostPlain: mocks.adminPostPlain,
  adminPatchPlain: mocks.adminPatchPlain,
  adminDelete: mocks.adminDelete,
}));
vi.mock("@/hooks/admin/use-admin-team", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/admin/use-admin-team")>()),
  useAdminCapabilities: () => ({ isAdmin: mocks.isAdmin }),
}));

import type { ReleaseNote, ReleaseNoteOptions } from "@/shared/release-notes.types";

import { renderRoutes } from "../users/admin-users-test-utils";
import { AdminReleaseNotesPage } from "./release-notes-page";

const OPTIONS: ReleaseNoteOptions = { kinds: ["feature", "improvement", "fix"] };

const RASCUNHO: ReleaseNote = {
  id: "v-draft",
  version: "2.2.0",
  title: null,
  status: "draft",
  // Esteve no ar e voltou para rascunho: a API NÃO limpa esta data.
  published_at: "2026-12-10T12:00:00.000Z",
  items: [{ id: "i1", text: "A busca ficou mais rápida", kind: "improvement" }],
  created_at: "2026-12-16T10:00:00.000Z",
  updated_at: "2026-12-16T10:00:00.000Z",
};

const PUBLICADA: ReleaseNote = {
  id: "v-live",
  version: "2.1.0",
  title: "Mais rápido para publicar",
  status: "published",
  published_at: "2026-12-14T12:00:00.000Z",
  items: [
    { id: "i2", text: "Corrigimos o envio de foto", kind: "fix" },
    { id: "i3", text: "Playlists nas aulas", kind: "feature" },
  ],
  created_at: "2026-12-14T10:00:00.000Z",
  updated_at: "2026-12-14T10:00:00.000Z",
};

const VAZIA: ReleaseNote = { ...RASCUNHO, id: "v-empty", version: "2.3.0", published_at: null, items: [] };

function abrir(notes: ReleaseNote[] = [RASCUNHO, PUBLICADA]) {
  mocks.adminGet.mockImplementation(async (path: string) => (path.endsWith("/options") ? OPTIONS : notes));
  return renderRoutes([{ path: "/", component: AdminReleaseNotesPage }], "/");
}

const menuDa = async (user: ReturnType<typeof userEvent.setup>, versao: string) => {
  await user.click(await screen.findByRole("button", { name: `Ações de “${versao}”` }));
};

beforeEach(() => {
  mocks.isAdmin = true;
  mocks.adminPostPlain.mockResolvedValue(RASCUNHO);
  mocks.adminPatchPlain.mockResolvedValue(RASCUNHO);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Novidades do app", () => {
  it("lista versão, quantas novidades e a situação", async () => {
    abrir();
    expect(await screen.findByText("2.1.0")).toBeInTheDocument();
    expect(screen.getByText("Mais rápido para publicar")).toBeInTheDocument();
    expect(screen.getByText("Publicada")).toBeInTheDocument();
    expect(screen.getByText("Rascunho")).toBeInTheDocument();
  });

  it("versão que voltou a rascunho NÃO mostra data de publicação", async () => {
    abrir();
    await screen.findByText("2.2.0");
    // a API mantém published_at ao despublicar; a coluna lê o status primeiro
    const linha = screen.getByText("2.2.0").closest("[role=row]") ?? screen.getByText("2.2.0").parentElement!;
    expect(within(linha as HTMLElement).queryByText(/10\/12\/2026/)).not.toBeInTheDocument();
    expect(within(linha as HTMLElement).getByText("—")).toBeInTheDocument();
  });

  it("não oferece publicar uma versão sem novidade", async () => {
    const user = userEvent.setup();
    abrir([VAZIA]);
    await screen.findByText("2.3.0");
    await menuDa(user, "2.3.0");
    // a peça desabilita com `aria-disabled`, para o item seguir focável e o motivo ser lido
    const publicar = await screen.findByRole("menuitem", { name: /Publicar/ });
    expect(publicar).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Escreva pelo menos uma novidade antes/)).toBeInTheDocument();
  });

  it("numa versão publicada, Excluir fica à vista e diz o caminho", async () => {
    const user = userEvent.setup();
    abrir();
    await screen.findByText("2.1.0");
    await menuDa(user, "2.1.0");
    // não some: fica desabilitado com o motivo, como a peça do menu pede
    const excluir = await screen.findByRole("menuitem", { name: /Excluir/ });
    expect(excluir).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Despublique a versão antes de excluir/)).toBeInTheDocument();
  });

  it("despublicar diz a verdade: some para quem ainda não viu", async () => {
    const user = userEvent.setup();
    abrir();
    await screen.findByText("2.1.0");
    await menuDa(user, "2.1.0");
    await user.click(await screen.findByRole("menuitem", { name: "Despublicar" }));

    // despublicar volta atrás, então o tom é neutro — e o diálogo é `dialog`, não `alertdialog`
    const confirm = await screen.findByRole("dialog");
    expect(within(confirm).getByText(/some para quem ainda não viu/i)).toBeInTheDocument();
    expect(within(confirm).getByText(/já leu, e isso não volta atrás/i)).toBeInTheDocument();
    // a frase que seria mentira não aparece
    expect(within(confirm).queryByText(/some do app/i)).not.toBeInTheDocument();
  });

  it("cria uma versão com as novidades na ordem da tela, com as categorias vindas da API", async () => {
    const user = userEvent.setup();
    abrir([]);
    await user.click(await screen.findByRole("button", { name: /Nova versão/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nova versão" });

    await user.type(within(dialog).getByLabelText("Versão"), "2.4.0");
    await user.click(within(dialog).getByRole("button", { name: /Acrescentar novidade/ }));
    await user.type(within(dialog).getByLabelText("Novidade 1"), "Primeira");
    await user.click(within(dialog).getByRole("button", { name: /Acrescentar novidade/ }));
    await user.type(within(dialog).getByLabelText("Novidade 2"), "Segunda");

    // a categoria vem de /options, não de lista fixa
    await user.selectOptions(within(dialog).getByLabelText("Categoria da novidade 2"), "fix");

    // sobe a segunda: a ordem da tela é a ordem do app
    await user.click(within(dialog).getByRole("button", { name: "Mover a novidade 2 para cima" }));
    await user.click(within(dialog).getByRole("button", { name: /Criar versão/ }));

    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalled());
    expect(mocks.adminPostPlain.mock.calls[0][1]).toEqual({
      version: "2.4.0",
      title: null,
      items: [
        { text: "Segunda", kind: "fix" },
        { text: "Primeira", kind: null },
      ],
    });
  });

  it("mover para a ponta não perde o foco, e remover também não", async () => {
    const user = userEvent.setup();
    abrir([]);
    await user.click(await screen.findByRole("button", { name: /Nova versão/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nova versão" });
    for (const texto of ["Primeira", "Segunda"]) {
      await user.click(within(dialog).getByRole("button", { name: /Acrescentar novidade/ }));
      await user.type(within(dialog).getAllByRole("textbox").at(-1)!, texto);
    }

    // sobe a 2ª: o botão de subir dela fica desabilitado, e o foco NÃO pode cair no corpo
    await user.click(within(dialog).getByRole("button", { name: "Mover a novidade 2 para cima" }));
    expect(document.activeElement).not.toBe(document.body);
    expect(within(dialog).getByRole("button", { name: "Mover a novidade 1 para baixo" })).toHaveFocus();

    // remove a última linha: o foco também não pode cair no corpo
    await user.click(within(dialog).getAllByRole("button", { name: /Remover a novidade/ }).at(-1)!);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("avisa antes de descartar o que foi digitado", async () => {
    const user = userEvent.setup();
    abrir([]);
    await user.click(await screen.findByRole("button", { name: /Nova versão/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nova versão" });
    await user.type(within(dialog).getByLabelText("Versão"), "2.5.0");

    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    expect(await screen.findByText(/não foi salvo e se perde ao fechar/i)).toBeInTheDocument();
    // voltar mantém o diálogo e o que estava escrito
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(within(await screen.findByRole("dialog", { name: "Nova versão" })).getByLabelText("Versão")).toHaveValue("2.5.0");
  });

  it("sem nada digitado, fechar não pergunta nada", async () => {
    const user = userEvent.setup();
    abrir([]);
    await user.click(await screen.findByRole("button", { name: /Nova versão/ }));
    await screen.findByRole("dialog", { name: "Nova versão" });
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nova versão" })).not.toBeInTheDocument());
    expect(screen.queryByText(/se perde ao fechar/i)).not.toBeInTheDocument();
  });

  it("quem não é administrador vê a lista, e ação nenhuma", async () => {
    mocks.isAdmin = false;
    abrir();
    await screen.findByText("2.1.0");
    expect(screen.getByText(/só permite acompanhar as novidades/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nova versão/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ações de/ })).not.toBeInTheDocument();
  });
});
