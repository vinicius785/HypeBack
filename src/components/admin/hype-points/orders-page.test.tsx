/**
 * Fila de pedidos do marketplace de Hype Points.
 *
 * O QUE PRECISA FUNCIONAR: listar os pedidos com status; andar a fila; pedir o rastreio ao enviar; cancelar com
 * motivo, dizendo que os pontos voltam ao criador.
 * O QUE NÃO PODE ACONTECER: endereço do criador à mostra para quem não é administrador da plataforma; botão de
 * despacho para quem não pode despachar; enviar sem transportadora e código.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listOrders: vi.fn(), changeOrder: vi.fn(), isAdmin: true }));

vi.mock("@/shared/services/admin-orders", () => ({
  listOrders: mocks.listOrders,
  changeOrder: mocks.changeOrder,
}));
vi.mock("@/hooks/admin/use-admin-team", () => ({
  useAdminCapabilities: () => ({
    role: mocks.isAdmin ? "admin" : "support",
    loading: false,
    isAdmin: mocks.isAdmin,
    can: () => mocks.isAdmin,
  }),
}));

import type { Order } from "@/shared/orders.types";

import { renderRoutes } from "../users/admin-users-test-utils";
import { AdminOrdersPage } from "./orders-page";

const ADDRESS = {
  zip: "01310-100",
  street: "Avenida Paulista",
  number: "1578",
  district: "Bela Vista",
  city: "São Paulo",
  state: "SP",
};

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: "od-1",
    number: "PD-1042",
    item: { id: "mk-2", title: "Camiseta Hype" },
    creator: { id: "cr-1", name: "Amanda Ramos", email: "amanda@exemplo.com", phone: "(11) 98888-1200" },
    address: ADDRESS,
    cost_points: 1200,
    status: "pending",
    placed_at: "2026-12-01T12:00:00.000Z",
    tracking: null,
    cancel_reason: null,
    refunded_points: null,
    history: [{ at: "2026-12-01T12:00:00.000Z", label: "Pedido feito pelo criador" }],
    ...overrides,
  };
}

function serve(rows: Order[]) {
  mocks.listOrders.mockResolvedValue({ data: rows, meta: { page: 1, per_page: 20, total: rows.length } });
}

function render() {
  return renderRoutes([{ path: "/admin/pedidos", component: () => <AdminOrdersPage /> }], "/admin/pedidos");
}

beforeEach(() => {
  mocks.isAdmin = true;
  mocks.listOrders.mockReset();
  mocks.changeOrder.mockReset();
  mocks.changeOrder.mockImplementation((id: string) => Promise.resolve(order({ id })));
});
afterEach(cleanup);

describe("fila de pedidos", () => {
  it("lista o pedido com o criador e o status", async () => {
    serve([order()]);
    render();

    expect(await screen.findByText("PD-1042")).toBeInTheDocument();
    // Dentro da tabela: "Aguardando" também é uma opção do filtro de status.
    const table = screen.getByRole("table");
    expect(within(table).getByText("Amanda Ramos")).toBeInTheDocument();
    expect(within(table).getByText("Aguardando")).toBeInTheDocument();
    expect(within(table).getByText("1.200 HP")).toBeInTheDocument();
  });

  it("esconde o endereço de quem não é administrador da plataforma", async () => {
    mocks.isAdmin = false;
    // O endereço vem preenchido de propósito: quem esconde é a tela, pelo papel de quem olha, e não o dado.
    serve([order()]);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Detalhes" }));

    expect(await screen.findByText(/só o administrador da plataforma vê/i)).toBeInTheDocument();
    expect(screen.queryByText(/Avenida Paulista/)).not.toBeInTheDocument();
    expect(screen.queryByText(/01310-100/)).not.toBeInTheDocument();
    // Sem poder despachar, não aparece o botão que anda a fila.
    expect(screen.queryByRole("button", { name: "Separar" })).not.toBeInTheDocument();
  });

  // Os dois casos usam o mesmo pedido, já em separação: o que muda de um para o outro é só o papel de quem olha.
  const WRITE_BUTTONS = ["Separar", "Enviar", "Marcar entregue", "Cancelar pedido"];

  it("quem não é administrador da plataforma acompanha a fila, mas não a move", async () => {
    mocks.isAdmin = false;
    serve([order({ status: "processing" })]);
    render();

    expect(await screen.findByText("PD-1042")).toBeInTheDocument();
    // A tela diz por que não há botão, em vez de deixar a coluna de ações só com "Detalhes" sem explicação.
    expect(screen.getByText(/só permite acompanhar a fila/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Detalhes" }));
    const drawer = await screen.findByRole("dialog");

    for (const name of WRITE_BUTTONS) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      expect(within(drawer).queryByRole("button", { name })).not.toBeInTheDocument();
    }
    // O painel abriu de verdade: o que falta nele é ação, não conteúdo.
    expect(within(drawer).getByRole("heading", { name: /PD-1042/ })).toBeInTheDocument();
    expect(mocks.changeOrder).not.toHaveBeenCalled();
  });

  it("o mesmo pedido, para o administrador da plataforma, anda e pode ser cancelado", async () => {
    serve([order({ status: "processing" })]);
    render();

    // O aviso é só para quem não despacha: quem despacha vê os botões, não a explicação.
    expect(await screen.findByRole("button", { name: "Enviar" })).toBeInTheDocument();
    expect(screen.queryByText(/só permite acompanhar a fila/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Detalhes" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("button", { name: "Cancelar pedido" })).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Enviar" })).toBeInTheDocument();
  });

  it("o administrador da plataforma vê o endereço de entrega", async () => {
    // O ramo que de fato põe dado pessoal na tela: sem este caso, esconder tudo passaria no resto da suíte.
    // Com complemento, que é a forma que o pedido real tem e a que junta as duas partes numa linha só.
    serve([order({ address: { ...ADDRESS, complement: "Apto 112" } })]);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Detalhes" }));

    expect(await screen.findByText("Avenida Paulista, 1578 · Apto 112")).toBeInTheDocument();
    expect(screen.queryByText(/só o administrador da plataforma vê/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Este pedido veio sem endereço.")).not.toBeInTheDocument();
  });

  it("o endereço que falta não é escondido como se fosse segredo", async () => {
    // Administrador e pedido sem endereço: dizer "só o administrador vê" seria mentir para quem está vendo.
    serve([order({ address: null })]);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Detalhes" }));

    expect(await screen.findByText("Este pedido veio sem endereço.")).toBeInTheDocument();
    expect(screen.queryByText(/só o administrador da plataforma vê/i)).not.toBeInTheDocument();
  });

  it("pede transportadora e código antes de marcar como enviado", async () => {
    serve([order({ status: "processing" })]);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Enviar" }));

    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Enviar" });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText(/transportadora/i), "Correios");
    await userEvent.type(within(dialog).getByLabelText(/código de rastreio/i), "br123456789br");
    expect(confirm).toBeEnabled();

    await userEvent.click(confirm);

    await waitFor(() =>
      expect(mocks.changeOrder).toHaveBeenCalledWith("od-1", {
        kind: "advance",
        to: "shipped",
        tracking: { carrier: "Correios", code: "BR123456789BR" },
      }),
    );
  });

  it("cancelar avisa que os pontos voltam e manda o motivo", async () => {
    serve([order()]);
    render();

    await userEvent.click(await screen.findByRole("button", { name: "Detalhes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancelar pedido" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/1\.200 pontos que gastou/)).toBeInTheDocument();

    await userEvent.type(within(dialog).getByRole("textbox"), "Produto sem estoque no fornecedor.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar pedido" }));

    await waitFor(() =>
      expect(mocks.changeOrder).toHaveBeenCalledWith("od-1", { kind: "cancel", reason: "Produto sem estoque no fornecedor." }),
    );
  });
});
