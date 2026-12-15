/**
 * Fila de denúncias da Comunidade.
 *
 * O QUE PRECISA FUNCIONAR: listar com a situação certa; "Fora do prazo" valer mais que "Aberta"; remover o
 * conteúdo; dispensar; e a fila nascer filtrada pelas abertas.
 * O QUE NÃO PODE ACONTECER: quem não é administrador ver botão de ação (remover conteúdo é irreversível);
 * oferecer "Remover conteúdo" numa AULA (a rota não apaga aula, e o botão prometeria o que não acontece); um erro
 * de uma denúncia reaparecer na próxima; inventar trecho onde o servidor não manda nenhum.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminGetEnvelope: vi.fn(),
  adminPatchPlain: vi.fn(),
  adminPostPlain: vi.fn(),
  isAdmin: true,
}));

vi.mock("@/hooks/admin/use-admin-team", () => ({
  useAdminCapabilities: () => ({ role: mocks.isAdmin ? "admin" : "support", loading: false, isAdmin: mocks.isAdmin, can: () => mocks.isAdmin }),
}));

vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminGetEnvelope: mocks.adminGetEnvelope,
  adminPatchPlain: mocks.adminPatchPlain,
  adminPostPlain: mocks.adminPostPlain,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import type { CommunityReport } from "@/shared/community-reports.types";

import { renderRoutes } from "../../users/admin-users-test-utils";
import { AdminReportsPage } from "./reports-page";

const BASE: CommunityReport = {
  id: "r1",
  target_type: "post",
  target_id: "p1",
  reason: "spam",
  details: "Está vendendo curso falso",
  status: "open",
  action: null,
  created_at: "2026-12-15T10:00:00.000Z",
  due_at: "2026-12-16T10:00:00.000Z",
  resolved_at: null,
  overdue: false,
  reporter: { id: "1", name: "Ana", username: "ana" },
  reported_user: { id: "2", name: "Bruno", username: "bruno" },
  content_preview: "compre agora meu curso",
};
const ATRASADA: CommunityReport = { ...BASE, id: "r2", target_type: "comment", overdue: true, reason: "harassment" };
const AULA: CommunityReport = {
  ...BASE,
  id: "r3",
  target_type: "lesson",
  target_id: "l1",
  reason: "inappropriate",
  reported_user: null,
  content_preview: null,
  details: null,
};

function lista(reports: CommunityReport[] = [BASE, ATRASADA, AULA]) {
  mocks.adminGetEnvelope.mockResolvedValue({ data: reports, meta: { page: 1, per_page: 20, total: reports.length, total_pages: 1 } });
  return renderRoutes([{ path: "/", component: AdminReportsPage }], "/");
}

beforeEach(() => {
  mocks.isAdmin = true;
  [mocks.adminGetEnvelope, mocks.adminPatchPlain, mocks.adminPostPlain].forEach((m) => m.mockReset());
  mocks.adminPatchPlain.mockResolvedValue(BASE);
  mocks.adminPostPlain.mockResolvedValue({});
});
afterEach(() => cleanup());

describe("a fila", () => {
  it("nasce mostrando só as abertas, que é o trabalho a fazer", async () => {
    lista();
    await screen.findByText(/Publicação · Spam/);
    expect(mocks.adminGetEnvelope).toHaveBeenCalledWith("/admin/community/reports", { status: "open", page: 1, per_page: 20 }, expect.anything());
  });

  it("fora do prazo vale mais que aberta na etiqueta", async () => {
    lista();
    await screen.findByText("Fora do prazo");
    // As três estão abertas e só uma está atrasada. Se a linha atrasada mostrasse as DUAS etiquetas, haveria
    // três "Aberta" — é essa contagem que prende a regra, e não a de "Fora do prazo" sozinha.
    expect(screen.getAllByText("Aberta")).toHaveLength(2);
    expect(screen.getAllByText("Fora do prazo")).toHaveLength(1);
  });

  it("sem trecho, diz que não há — não deixa a célula muda", async () => {
    lista();
    expect(await screen.findByText("Sem trecho para mostrar")).toBeInTheDocument();
  });

  it("aula denunciada não tem pessoa responsável, e a tela diz isso", async () => {
    lista();
    expect(await screen.findByText("Sem pessoa responsável")).toBeInTheDocument();
  });

  it("trocar para 'Todas' tira o filtro do pedido, em vez de mandar a palavra da tela", async () => {
    lista();
    await screen.findByText(/Publicação · Spam/);
    await userEvent.selectOptions(screen.getByRole("combobox"), "all");
    await waitFor(() =>
      expect(mocks.adminGetEnvelope).toHaveBeenLastCalledWith(
        "/admin/community/reports",
        { status: undefined, page: 1, per_page: 20 },
        expect.anything(),
      ),
    );
  });

  it("vazia, explica o que isso significa", async () => {
    lista([]);
    expect(await screen.findByText("Nenhuma denúncia aberta")).toBeInTheDocument();
  });
});

describe("o detalhe e as ações", () => {
  async function abrir(indice: number) {
    lista();
    await screen.findByText(/Publicação · Spam/);
    await userEvent.click(screen.getAllByRole("button", { name: "Detalhes" })[indice]);
    return screen.findByRole("dialog");
  }

  /** A gaveta fecha ao agir, então o diálogo é o único que sobra na tela. */
  async function confirmar(nome: string) {
    const caixa = await screen.findByRole(nome === "Remover conteúdo" ? "alertdialog" : "dialog");
    await userEvent.click(within(caixa).getByRole("button", { name: nome }));
  }

  it("publicação: remover o conteúdo chama a rota de remover", async () => {
    const gaveta = await abrir(0);
    await userEvent.click(within(gaveta).getByRole("button", { name: "Remover conteúdo" }));
    await confirmar("Remover conteúdo");
    await waitFor(() => expect(mocks.adminPostPlain).toHaveBeenCalledWith("/admin/community/reports/r1/remove-content"));
  });

  it("dispensar encerra como sem infração", async () => {
    const gaveta = await abrir(0);
    await userEvent.click(within(gaveta).getByRole("button", { name: "Dispensar" }));
    await confirmar("Dispensar");
    await waitFor(() =>
      expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/community/reports/r1", { status: "dismissed", action: "no_violation" }),
    );
  });

  it("AULA não oferece remover conteúdo, e explica por quê", async () => {
    const gaveta = await abrir(2);
    expect(within(gaveta).queryByRole("button", { name: "Remover conteúdo" })).not.toBeInTheDocument();
    expect(within(gaveta).getByRole("button", { name: "Resolver" })).toBeInTheDocument();
    expect(within(gaveta).getByText(/não é apagada por aqui/i)).toBeInTheDocument();
    expect(within(gaveta).getByText(/aba Conteúdos/i)).toBeInTheDocument();
  });

  it("aula: resolver registra que a equipe olhou, sem mandar ação nenhuma", async () => {
    const gaveta = await abrir(2);
    await userEvent.click(within(gaveta).getByRole("button", { name: "Resolver" }));
    await confirmar("Resolver");
    await waitFor(() => expect(mocks.adminPatchPlain).toHaveBeenCalledWith("/admin/community/reports/r3", { status: "actioned", action: undefined }));
  });

  it("aula: o detalhe diz por que não há trecho, em vez de só omitir", async () => {
    const gaveta = await abrir(2);
    expect(within(gaveta).getByText(/não manda trecho de aula/i)).toBeInTheDocument();
  });

  it("aula: o diálogo repete que a aula continua no app — é ali que se decide", async () => {
    const gaveta = await abrir(2);
    await userEvent.click(within(gaveta).getByRole("button", { name: "Resolver" }));
    const caixa = await screen.findByRole("dialog");
    expect(within(caixa).getByText(/A aula continua no app/i)).toBeInTheDocument();
    expect(within(caixa).getByText(/aba Conteúdos/i)).toBeInTheDocument();
  });

  it("denúncia já resolvida não oferece ação a ninguém, nem ao administrador", async () => {
    lista([{ ...BASE, status: "actioned", action: "content_removed", resolved_at: "2026-12-15T12:00:00.000Z" }]);
    await userEvent.click(await screen.findByRole("button", { name: "Detalhes" }));
    const gaveta = await screen.findByRole("dialog");
    expect(within(gaveta).queryByRole("button", { name: "Dispensar" })).not.toBeInTheDocument();
    expect(within(gaveta).getByText("Conteúdo removido")).toBeInTheDocument();
    expect(within(gaveta).getByText("Resolvida em")).toBeInTheDocument();
  });

  it("o erro de uma denúncia não reaparece na próxima", async () => {
    mocks.adminPatchPlain.mockRejectedValueOnce(new Error("falhou"));
    const gaveta = await abrir(0);
    await userEvent.click(within(gaveta).getByRole("button", { name: "Dispensar" }));
    await confirmar("Dispensar");
    expect(await screen.findByText(/Não foi possível dispensar a denúncia/)).toBeInTheDocument();
    // Volta, e abre OUTRA denúncia: o diálogo nasce limpo porque só existe enquanto a ação existe.
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Detalhes" })[1]);
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Dispensar" }));
    // Ancorado no diálogo NOVO: asserção de ausência sem esperar passa de graça antes de a tela pintar.
    const novo = await screen.findByRole("dialog");
    expect(within(novo).queryByText(/Não foi possível/)).not.toBeInTheDocument();
  });
});

describe("quem não é administrador", () => {
  it("acompanha a fila sem nenhum botão de ação, e sabe por quê", async () => {
    mocks.isAdmin = false;
    lista();
    await screen.findByText(/Publicação · Spam/);
    expect(screen.getByText(/só permite acompanhar a fila/i)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Detalhes" })[0]);
    const gaveta = await screen.findByRole("dialog");
    expect(within(gaveta).queryByRole("button", { name: "Remover conteúdo" })).not.toBeInTheDocument();
    expect(within(gaveta).queryByRole("button", { name: "Dispensar" })).not.toBeInTheDocument();
    // Dois "Fechar": o "×" do canto e o do rodapé. Sem ação nenhuma, é só isso que sobra.
    expect(within(gaveta).getAllByRole("button", { name: "Fechar" })).toHaveLength(2);
  });
});
