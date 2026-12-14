import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/admin/admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/admin-client")>();
  return { ...actual, adminGet: api.get, adminPost: api.post };
});

import { PlanCard } from "./plan-card";

const rules = [{ feature_id: 1, feature_key: "franchise", enabled: true, limit_value: null }];
const PLANS = [
  { id: 1, audience: "workspace", code: "free", name: "Free", is_default: true, active: true, sort_order: 1, rules: [] },
  { id: 2, audience: "workspace", code: "basic", name: "Basic", is_default: false, active: true, sort_order: 2, rules: [] },
  { id: 3, audience: "workspace", code: "pro", name: "Pro", is_default: false, active: true, sort_order: 3, rules },
];
const subject = (over = {}) => ({ enforced: true, audience: "workspace", plan: { code: "free", name: "Free" }, source: "default", ends_at: null, ...over });

function setup(props: Partial<React.ComponentProps<typeof PlanCard>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PlanCard type="workspace" id="ws-uuid" name="Marca Teste" {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  api.get.mockImplementation(async (path: string) => (path === "/admin/plans" ? PLANS : path === "/admin/plans/features" ? [] : subject()));
  api.post.mockResolvedValue({});
});

describe("Plano da marca no Admin", () => {
  it("mostra o plano atual e que é o padrão", async () => {
    setup();
    expect(await screen.findByText("Free")).toBeInTheDocument();
    expect(screen.getByText(/Plano padrão/)).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/admin/plans/subject", { subject_type: "workspace", subject_id: "ws-uuid" }, expect.anything());
  });

  it("altera para Pro com motivo, sem data de término", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Alterar plano" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByRole("radio", { name: /Pro/ }));
    await user.type(within(dialog).getByRole("textbox"), "Piloto da franquia");
    await user.click(within(dialog).getByRole("button", { name: "Mudar para Pro" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][0]).toBe("/admin/plans/grant");
    expect(api.post.mock.calls[0][1]).toEqual({ plan_code: "pro", reason: "Piloto da franquia", subject_type: "workspace", subject_id: "ws-uuid" });
  });

  it("cada plano mostra o que inclui; o atual vem marcado e não dá para confirmar sem mudar nada", async () => {
    api.get.mockImplementation(async (path: string) => (path === "/admin/plans" ? PLANS : path === "/admin/plans/features" ? [{ id: 1, key: "franchise", name: "Franquias", description: null, audience: "workspace" }] : subject()));
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Alterar plano" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("radio", { name: /Pro.*Franquias/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Free.*Atual/ })).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox"), "Sem mudança");
    expect(within(dialog).getByRole("button", { name: "Alterar plano" })).toBeDisabled();
  });

  it("a data de término é opcional: só aparece se pedida e vai na concessão", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Alterar plano" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(await within(dialog).findByRole("radio", { name: /Basic/ }));
    await user.click(within(dialog).getByRole("button", { name: "Definir data de término" }));
    const day = new Date();
    day.setDate(day.getDate() + 10);
    const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    await user.type(within(dialog).getByLabelText("Termina em"), iso);
    await user.type(within(dialog).getByPlaceholderText(/Explique/), "Teste com data");
    await user.click(within(dialog).getByRole("button", { name: "Mudar para Basic" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ plan_code: "basic", ends_at: expect.any(String) });
  });

  it("só o botão Voltar ao padrão aparece quando há concessão, e encerra com motivo", async () => {
    api.get.mockImplementation(async (path: string) => (path === "/admin/plans" ? PLANS : path === "/admin/plans/features" ? [] : subject({ plan: { code: "pro", name: "Pro" }, source: "manual" })));
    const user = userEvent.setup();
    setup();
    // O selo da concessão já era destacado antes do conserto do caso pago, e não pode
    // perder o destaque: sem esta linha, destacar SÓ a assinatura paga passaria em verde.
    expect(await screen.findByText("Pro")).toHaveAttribute("data-tone", "ok");
    await user.click(await screen.findByRole("button", { name: "Voltar ao padrão" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Fim do piloto");
    await user.click(within(dialog).getByRole("button", { name: "Voltar ao padrão" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/admin/plans/revoke", { reason: "Fim do piloto", subject_type: "workspace", subject_id: "ws-uuid" }, expect.anything()));
  });

  it("plano pago no site não é chamado de plano padrão", async () => {
    api.get.mockImplementation(async (path: string) =>
      path === "/admin/plans" ? PLANS : path === "/admin/plans/features" ? [] : subject({ plan: { code: "pro", name: "Pro" }, source: "site" }),
    );
    setup();
    expect(await screen.findByText("Pro")).toBeInTheDocument();
    expect(screen.getByText("Assinatura paga no site.")).toBeInTheDocument();
    // O defeito que isto tranca: tudo que não era "manual" caía no texto do plano padrão.
    expect(screen.queryByText(/Plano padrão/)).toBeNull();
    expect(screen.queryByText(/Concedido pelo Admin/)).toBeNull();
    // Encerrar concessão não se aplica a quem paga: o botão não é oferecido.
    expect(screen.queryByRole("button", { name: "Voltar ao padrão" })).toBeNull();
    // E o selo não sai apagado: quem paga não está no plano padrão.
    expect(screen.getByText("Pro")).toHaveAttribute("data-tone", "ok");
  });

  it("o selo só sai apagado no plano padrão", async () => {
    setup();
    expect(await screen.findByText("Free")).toHaveAttribute("data-tone", "muted");
  });

  it("mostra a troca marcada, com o NOME do plano futuro e não o código", async () => {
    api.get.mockImplementation(async (path: string) =>
      path === "/admin/plans"
        ? PLANS
        : path === "/admin/plans/features"
          ? []
          : subject({
              plan: { code: "pro", name: "Pro" },
              source: "site",
              pending: { action: "change", plan: "basic", effective_at: "2027-01-14T03:00:00.000Z" },
            }),
    );
    setup();
    expect(await screen.findByText("Troca marcada para Basic em 14/01/2027.")).toBeInTheDocument();
    // A linha de origem continua lá: a troca é informação a mais, não no lugar dela.
    expect(screen.getByText("Assinatura paga no site.")).toBeInTheDocument();
  });

  it("cancelamento marcado não inventa plano futuro", async () => {
    api.get.mockImplementation(async (path: string) =>
      path === "/admin/plans"
        ? PLANS
        : path === "/admin/plans/features"
          ? []
          : subject({
              plan: { code: "pro", name: "Pro" },
              source: "site",
              pending: { action: "cancel", plan: null, effective_at: "2027-01-14T03:00:00.000Z" },
            }),
    );
    setup();
    expect(await screen.findByText("Cancelamento marcado em 14/01/2027.")).toBeInTheDocument();
    expect(screen.queryByText(/Troca marcada/)).toBeNull();
  });

  it("plano futuro desativado: mostra o código rotulado, nunca disfarçado de nome", async () => {
    api.get.mockImplementation(async (path: string) =>
      path === "/admin/plans"
        ? PLANS.filter((p) => p.code !== "basic") // Basic foi desativado depois da troca marcada
        : path === "/admin/plans/features"
          ? []
          : subject({
              plan: { code: "pro", name: "Pro" },
              source: "site",
              pending: { action: "change", plan: "basic", effective_at: "2027-01-14T03:00:00.000Z" },
            }),
    );
    setup();
    expect(await screen.findByText("Troca marcada para o plano de código basic em 14/01/2027.")).toBeInTheDocument();
  });

  it("troca sem data não escreve data vazia", async () => {
    api.get.mockImplementation(async (path: string) =>
      path === "/admin/plans"
        ? PLANS
        : path === "/admin/plans/features"
          ? []
          : subject({
              plan: { code: "pro", name: "Pro" },
              source: "site",
              pending: { action: "change", plan: "basic", effective_at: null },
            }),
    );
    setup();
    // Sem o guard do `quando`, formatDate(null) devolveria "—" e sairia "… para Basic em —.".
    expect(await screen.findByText("Troca marcada para Basic.")).toBeInTheDocument();
  });

  it("espera a lista de planos: não escreve o código enquanto o nome não chega", async () => {
    let liberarLista: (planos: unknown) => void = () => {};
    const listaPresa = new Promise((resolve) => {
      liberarLista = resolve;
    });
    api.get.mockImplementation(async (path: string) =>
      path === "/admin/plans"
        ? listaPresa
        : path === "/admin/plans/features"
          ? []
          : subject({
              plan: { code: "pro", name: "Pro" },
              source: "site",
              pending: { action: "change", plan: "basic", effective_at: "2027-01-14T03:00:00.000Z" },
            }),
    );
    setup();
    // O cartão já renderizou (a origem está lá), mas a linha da troca espera o nome:
    // sem esta espera, ela apareceria com o código e trocaria de texto no quadro seguinte.
    expect(await screen.findByText("Assinatura paga no site.")).toBeInTheDocument();
    expect(screen.queryByText(/Troca marcada/)).toBeNull();
    liberarLista(PLANS);
    expect(await screen.findByText("Troca marcada para Basic em 14/01/2027.")).toBeInTheDocument();
  });

  it("sem troca marcada, nenhuma linha é escrita", async () => {
    setup();
    await screen.findByText("Free");
    expect(screen.queryByText(/Troca marcada/)).toBeNull();
    expect(screen.queryByText(/Cancelamento marcado/)).toBeNull();
  });

  it("sem permissão de editar, só mostra o plano", async () => {
    setup({ canEdit: false });
    expect(await screen.findByText("Free")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Alterar plano" })).toBeNull();
  });
});
