import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/admin/admin-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/admin-client")>()),
  adminPost: api.post,
}));
// o `adminToast` do kit é quem fala com o `sonner`: o aviso chega com o texto
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const caps = vi.hoisted(() => ({ can: true }));
vi.mock("@/hooks/admin/use-admin-team", () => ({
  useAdminCapabilities: () => ({ role: "support", loading: false, isAdmin: false, can: (p: string) => p === "support.manage" && caps.can }),
}));

import { toast } from "sonner";

import { toAdminApiError } from "@/lib/admin/admin-client";

import { UserHypePointsCard, useHypePointsGrantAction, type HypePointsBlockedReason } from "./user-hype-points-card";

function setup(props: Partial<React.ComponentProps<typeof UserHypePointsCard>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const arvore = (extra: Partial<React.ComponentProps<typeof UserHypePointsCard>> = {}) => (
    <QueryClientProvider client={client}>
      <UserHypePointsCard userId={3952} name="Ana Souza" kind="creator" {...props} {...extra} />
    </QueryClientProvider>
  );
  const r = render(arvore());
  // o cartão continua montado: é o que faz a Idempotency-Key sobreviver a fechar e reabrir o diálogo
  return { ...r, mostra: (extra: Partial<React.ComponentProps<typeof UserHypePointsCard>>) => r.rerender(arvore(extra)) };
}

/** Abre o diálogo, escolhe um valor e escreve o motivo; devolve o diálogo. */
async function fill(user: ReturnType<typeof userEvent.setup>, value: string, reason: string) {
  await user.click(await screen.findByRole("button", { name: "Enviar Hype Points" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("radio", { name: value }));
  await user.type(within(dialog).getByRole("textbox"), reason);
  return dialog;
}

beforeEach(() => {
  api.post.mockReset();
  vi.mocked(toast.success).mockReset();
  caps.can = true;
  api.post.mockResolvedValue({ user_id: 3952, points: 50, balance: 475, event_id: 1234 });
});

describe("Enviar Hype Points pela ficha da pessoa", () => {
  it("oferece exatamente 25, 50 e 100, e nada de campo livre", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Enviar Hype Points" }));
    const dialog = await screen.findByRole("dialog");
    const group = within(dialog).getByRole("radiogroup", { name: "Quantidade de Hype Points" });
    expect(within(group).getAllByRole("radio").map((b) => b.textContent)).toEqual(["25", "50", "100"]);
    // o único campo de digitar no diálogo é o motivo: não há caixa para digitar um valor qualquer
    expect(within(dialog).getAllByRole("textbox")).toHaveLength(1);
    expect(within(dialog).queryByRole("spinbutton")).not.toBeInTheDocument();
  });

  it("manda o valor escolhido e o motivo, com Idempotency-Key", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await fill(user, "50", "Pedido atrasado por nossa causa");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][0]).toBe("/admin/hype-points/grants");
    expect(api.post.mock.calls[0][1]).toEqual({ user_id: 3952, points: 50, reason: "Pedido atrasado por nossa causa" });
    expect(api.post.mock.calls[0][2].idempotencyKey).toEqual(expect.any(String));
  });

  it("o aviso mostra o saldo que a API devolveu, não uma soma feita na tela", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({ user_id: 3952, points: 25, balance: 90, event_id: 7 });
    setup();
    const dialog = await fill(user, "25", "Desculpa pelo erro no extrato");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 25 Hype Points" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    // 90 veio do servidor. Uma tela que somasse 25 a algum saldo próprio escreveria outro número.
    expect(vi.mocked(toast.success).mock.calls[0][0]).toContain("90");
    expect(vi.mocked(toast.success).mock.calls[0][0]).toContain("25 Hype Points enviados");
  });

  it("tentar de novo depois de uma falha repete a MESMA Idempotency-Key: não vira segundo crédito", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(new Error("rede caiu"));
    setup();
    const dialog = await fill(user, "50", "Compensação pelo transtorno");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    // o diálogo continua aberto, com o valor e o motivo preservados
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][2].idempotencyKey).toBe(api.post.mock.calls[0][2].idempotencyKey);
  });

  it("não dá para confirmar sem escolher um valor", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Enviar Hype Points" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Motivo suficiente");
    expect(within(dialog).getByRole("button", { name: "Enviar Hype Points" })).toBeDisabled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("não dá para confirmar sem motivo", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Enviar Hype Points" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "100" }));
    await user.click(within(dialog).getByRole("button", { name: "Enviar 100 Hype Points" }));
    expect(api.post).not.toHaveBeenCalled();
  });

  it("o erro da API aparece dentro do diálogo, que não fecha", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValue(
      toAdminApiError(409, { statusCode: 409, message: "Esta conta está suspensa e não pode receber Hype Points.", error: "HYPE_POINTS_USER_SUSPENDED" }),
    );
    setup();
    const dialog = await fill(user, "50", "Cortesia de desculpas");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Esta conta está suspensa e não pode receber Hype Points.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("conta suspensa: diz por que não dá e não deixa abrir", async () => {
    setup({ blocked: "suspended" });
    expect(await screen.findByRole("button", { name: "Enviar Hype Points" })).toBeDisabled();
    expect(screen.getByText(/Esta conta está suspensa e não pode receber Hype Points/)).toBeInTheDocument();
  });

  it("o cartão não mostra saldo nenhum: a ficha não recebe esse número do servidor", async () => {
    setup();
    expect(await screen.findByRole("button", { name: "Enviar Hype Points" })).toBeInTheDocument();
    // `AdminUserDetail` não traz `hype_points`. Qualquer "Saldo: N" aqui seria número inventado.
    expect(screen.queryByText(/Saldo/)).not.toBeInTheDocument();
    // a rede mais larga, sobre o nó do bloco: falha com mensagem legível e sem quebrar com dois casamentos
    expect(screen.getByRole("region", { name: "Hype Points" }).textContent).not.toMatch(/\d/);
  });

  it("o saldo grande sai com separador de milhar, como no resto do painel", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({ user_id: 3952, points: 100, balance: 12500, event_id: 9 });
    setup();
    const dialog = await fill(user, "100", "Cortesia pelo tempo perdido");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 100 Hype Points" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(vi.mocked(toast.success).mock.calls[0][0]).toContain("12.500");
  });

  it("no sucesso o diálogo FECHA: um diálogo aberto convidaria a um segundo crédito", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await fill(user, "50", "Cortesia pelo atraso");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("enquanto grava, trava tudo: o botão vira Enviando… e os três valores não aceitam clique", async () => {
    const user = userEvent.setup();
    let solta: (v: unknown) => void = () => {};
    api.post.mockImplementation(() => new Promise((resolve) => { solta = resolve; }));
    setup();
    const dialog = await fill(user, "50", "Compensação pelo transtorno");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    const enviando = await within(dialog).findByRole("button", { name: "Enviando…" });
    expect(enviando).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: "100" })).toBeDisabled();
    // clicar de novo no meio do voo não pode virar um segundo POST
    await user.click(enviando);
    expect(api.post).toHaveBeenCalledTimes(1);
    solta({ user_id: 3952, points: 50, balance: 300, event_id: 5 });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("a linha do diálogo usa o vocabulário da casa: Criador, nunca influenciador", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Enviar Hype Points" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Criador · Ana Souza")).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/influenciador/i);
  });

  it("conta excluída também não recebe: o saldo dela foi zerado na exclusão", async () => {
    setup({ blocked: "deleted" });
    expect(await screen.findByRole("button", { name: "Enviar Hype Points" })).toBeDisabled();
    expect(screen.getByText(/Esta conta foi excluída e não recebe Hype Points/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("fechar e reabrir depois de uma falha mantém a MESMA chave: não vira segundo crédito", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(new Error("a resposta se perdeu"));
    setup();
    const dialog = await fill(user, "50", "Desculpa pelo erro");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    // a pessoa desiste, fecha, e volta para tentar de novo com o mesmo valor e o mesmo motivo
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const outra = await fill(user, "50", "Desculpa pelo erro");
    await user.click(within(outra).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][2].idempotencyKey).toBe(api.post.mock.calls[0][2].idempotencyKey);
  });

  it("a chave NÃO atravessa para outra pessoa: mesmo corpo, outra ficha, chave nova", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(new Error("a resposta se perdeu"));
    const { mostra } = setup();
    const dialog = await fill(user, "50", "Desculpa pelo erro");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    // a rota muda para outra pessoa com o cartão ainda montado
    mostra({ userId: 7777, name: "Bruno Lima" });
    const outra = await fill(user, "50", "Desculpa pelo erro");
    await user.click(within(outra).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][1]).toMatchObject({ user_id: 7777 });
    expect(api.post.mock.calls[1][2].idempotencyKey).not.toBe(api.post.mock.calls[0][2].idempotencyKey);
  });

  it("depois de um sucesso a chave é nova: a segunda cortesia de propósito credita mesmo", async () => {
    const user = userEvent.setup();
    setup();
    const d1 = await fill(user, "50", "Primeira desculpa");
    await user.click(within(d1).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const d2 = await fill(user, "50", "Primeira desculpa");
    await user.click(within(d2).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][2].idempotencyKey).not.toBe(api.post.mock.calls[0][2].idempotencyKey);
  });

  it("suspender a conta com o diálogo aberto tira o diálogo, e reativar não o traz de volta sozinho", async () => {
    const user = userEvent.setup();
    const { mostra } = setup();
    await fill(user, "50", "Cortesia pelo transtorno");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    mostra({ blocked: "suspended" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // reativada: o diálogo NÃO pode reaparecer sozinho, vazio, roubando o foco de quem não pediu nada
    mostra({ blocked: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar Hype Points" })).toBeEnabled();
  });

  // A API NÃO põe o corpo no hash de idempotência: a mesma chave com corpo diferente devolve a resposta
  // antiga EM SILÊNCIO. Então "corpo diferente → chave diferente" não é detalhe do cliente, é o que impede
  // a tela de dizer "50 creditados" mostrando o saldo de um crédito de 25 que já tinha acontecido.
  it("trocar o valor depois de uma falha gera chave NOVA: a API devolveria o crédito antigo com a mesma", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(new Error("a resposta se perdeu"));
    setup();
    const dialog = await fill(user, "25", "Desculpa pelo transtorno");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 25 Hype Points" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    // "falhou, vou mandar mais" — sem sair do diálogo
    await user.click(within(dialog).getByRole("radio", { name: "50" }));
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][1]).toMatchObject({ points: 50 });
    expect(api.post.mock.calls[1][2].idempotencyKey).not.toBe(api.post.mock.calls[0][2].idempotencyKey);
  });

  it("corrigir o motivo depois de uma falha também gera chave nova", async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(new Error("a resposta se perdeu"));
    setup();
    const dialog = await fill(user, "50", "Desculpa pelo trasntorno");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    await user.clear(within(dialog).getByRole("textbox"));
    await user.type(within(dialog).getByRole("textbox"), "Desculpa pelo transtorno");
    await user.click(within(dialog).getByRole("button", { name: "Enviar 50 Hype Points" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][2].idempotencyKey).not.toBe(api.post.mock.calls[0][2].idempotencyKey);
  });

  it("sem permissão de suporte, o bloco inteiro não aparece", () => {
    caps.can = false;
    setup();
    expect(screen.queryByText("Hype Points")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar Hype Points" })).not.toBeInTheDocument();
  });
});

/* O mesmo envio pelo menu "Mais" da ficha, em vez de cartão no Resumo. Quem monta o gancho é o componente das
   ações, que não desmonta ao fechar o diálogo — é disso que a Idempotency-Key depende. */
describe("como item do menu Mais", () => {
  function Hospedeiro({ blocked = null }: { blocked?: HypePointsBlockedReason }) {
    const { item, dialog } = useHypePointsGrantAction({ userId: 3952, name: "Ana Souza", kind: "creator", blocked });
    return (
      <>
        {item ? (
          <button type="button" disabled={item.disabled} onClick={item.onSelect}>
            {item.label}
          </button>
        ) : null}
        {item?.disabledReason ? <p>{item.disabledReason}</p> : null}
        {dialog}
      </>
    );
  }

  function montar(blocked: HypePointsBlockedReason = null) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <Hospedeiro blocked={blocked} />
      </QueryClientProvider>,
    );
  }

  it("o item abre o mesmo diálogo de envio", async () => {
    const user = userEvent.setup();
    montar();
    await user.click(screen.getByRole("button", { name: "Enviar Hype Points" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("conta suspensa: o item continua à vista, desabilitado e dizendo por quê", () => {
    montar("suspended");
    const item = screen.getByRole("button", { name: "Enviar Hype Points" });
    expect(item).toBeDisabled();
    // o motivo é texto de verdade, que o leitor de tela alcança — e não um `title` de botão
    expect(screen.getByText(/Esta conta está suspensa e não pode receber Hype Points/)).toBeInTheDocument();
  });

  it("sem a permissão de suporte não há item nenhum", () => {
    caps.can = false;
    montar();
    expect(screen.queryByRole("button", { name: "Enviar Hype Points" })).not.toBeInTheDocument();
    caps.can = true;
  });
});
