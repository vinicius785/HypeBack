/**
 * Fila dos pedidos de produtos físicos do marketplace. A API ainda não tem essas rotas (MP-3): enquanto isso, a
 * fila vive só nesta aba do navegador (dados de exemplo). Contrato proposto, para trocar o mock:
 *
 * - `GET /admin/hype-points/orders?status=&q=&page=&per_page=` → `{ data, meta }`, como as demais listas do Admin;
 * - `POST /admin/hype-points/orders/:id/status` com `{ status, tracking? }` — a API recusa transição fora de ordem
 *   (409 `INVALID_STATE_TRANSITION`) e exige `tracking` ao passar para `shipped`;
 * - `POST /admin/hype-points/orders/:id/cancel` com `{ reason }` — devolve os pontos ao criador e responde com o
 *   pedido já cancelado e `refunded_points` preenchido;
 * - `GET /admin/hype-points/orders/:id` para o painel lateral. Hoje o painel lê a linha que a lista já trouxe, que
 *   basta para o que ele mostra; quando a rota existir, vale buscar por id, como as filas de Suporte e de
 *   Solicitações de conta fazem, para o painel ter carregando e erro próprios e não depender da página aberta.
 *
 * Três coisas que a API precisa garantir, e que a tela sozinha não resolve:
 * 1. `address` só vai para o administrador da plataforma; para os outros papéis vem `null`;
 * 2. mudar status e cancelar são só do administrador da plataforma (decisão de 04/12): suporte e somente leitura
 *    leem a fila e recebem 403 na escrita. Isso cabe no papel que já existe — não é preciso criar chave nova;
 * 3. toda escrita leva `Idempotency-Key`, para um clique repetido não estornar duas vezes.
 *
 * Para ligar na API, ponha `USE_MOCK = false` e preencha as funções.
 */
import type { Order, OrderChange, OrdersListParams, OrdersListResult } from "@/shared/orders.types";

const USE_MOCK = true;

const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString();

let store: Order[] = [
  {
    id: "od-1",
    number: "PD-1042",
    item: { id: "mk-2", title: "Camiseta Hype" },
    creator: { id: "cr-1", name: "Amanda Ramos", email: "amanda.ramos@exemplo.com", phone: "(11) 98888-1200" },
    address: {
      zip: "01310-100",
      street: "Avenida Paulista",
      number: "1578",
      complement: "Apto 112",
      district: "Bela Vista",
      city: "São Paulo",
      state: "SP",
    },
    cost_points: 1200,
    status: "pending",
    placed_at: hoursAgo(5),
    tracking: null,
    cancel_reason: null,
    refunded_points: null,
    history: [{ at: hoursAgo(5), label: "Pedido feito pelo criador" }],
  },
  {
    id: "od-2",
    number: "PD-1041",
    item: { id: "mk-2", title: "Camiseta Hype" },
    creator: { id: "cr-2", name: "Milena Melo", email: "milena.melo@exemplo.com", phone: "(21) 97777-3400" },
    address: {
      zip: "22071-900",
      street: "Rua Barata Ribeiro",
      number: "240",
      district: "Copacabana",
      city: "Rio de Janeiro",
      state: "RJ",
    },
    cost_points: 1200,
    status: "processing",
    placed_at: hoursAgo(30),
    tracking: null,
    cancel_reason: null,
    refunded_points: null,
    history: [
      { at: hoursAgo(30), label: "Pedido feito pelo criador" },
      { at: hoursAgo(26), label: "Em separação" },
    ],
  },
  {
    id: "od-3",
    number: "PD-1038",
    item: { id: "mk-3", title: "Caneca Hype" },
    creator: { id: "cr-3", name: "Rafael Pinho", email: "rafael.pinho@exemplo.com", phone: "(31) 96666-7788" },
    address: {
      zip: "30140-071",
      street: "Rua da Bahia",
      number: "1022",
      complement: "Sala 7",
      district: "Centro",
      city: "Belo Horizonte",
      state: "MG",
    },
    cost_points: 800,
    status: "shipped",
    placed_at: hoursAgo(74),
    tracking: { carrier: "Correios", code: "BR123456789BR" },
    cancel_reason: null,
    refunded_points: null,
    history: [
      { at: hoursAgo(74), label: "Pedido feito pelo criador" },
      { at: hoursAgo(70), label: "Em separação" },
      { at: hoursAgo(48), label: "Enviado pelos Correios (BR123456789BR)" },
    ],
  },
  {
    id: "od-4",
    number: "PD-1030",
    item: { id: "mk-2", title: "Camiseta Hype" },
    creator: { id: "cr-4", name: "Bruna Antunes", email: "bruna.antunes@exemplo.com", phone: "(41) 95555-1010" },
    address: {
      zip: "80010-010",
      street: "Rua XV de Novembro",
      number: "300",
      district: "Centro",
      city: "Curitiba",
      state: "PR",
    },
    cost_points: 1200,
    status: "delivered",
    placed_at: hoursAgo(220),
    tracking: { carrier: "Correios", code: "BR987654321BR" },
    cancel_reason: null,
    refunded_points: null,
    history: [
      { at: hoursAgo(220), label: "Pedido feito pelo criador" },
      { at: hoursAgo(214), label: "Em separação" },
      { at: hoursAgo(190), label: "Enviado pelos Correios (BR987654321BR)" },
      { at: hoursAgo(120), label: "Entregue" },
    ],
  },
  {
    id: "od-5",
    number: "PD-1025",
    item: { id: "mk-3", title: "Caneca Hype" },
    creator: { id: "cr-5", name: "Caio Vasques", email: "caio.vasques@exemplo.com", phone: "(51) 94444-2020" },
    address: {
      zip: "90010-150",
      street: "Rua dos Andradas",
      number: "1234",
      district: "Centro Histórico",
      city: "Porto Alegre",
      state: "RS",
    },
    cost_points: 800,
    status: "canceled",
    placed_at: hoursAgo(300),
    tracking: null,
    cancel_reason: "Produto sem estoque no fornecedor.",
    refunded_points: 800,
    history: [
      { at: hoursAgo(300), label: "Pedido feito pelo criador" },
      { at: hoursAgo(280), label: "Cancelado, com 800 pontos devolvidos" },
    ],
  },
];

const later = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 120));
const notWired = () => new Error("Rotas dos pedidos ainda não ligadas.");

const STATUS_DONE_LABEL = {
  processing: "Em separação",
  shipped: "Enviado",
  delivered: "Entregue",
} as const;

export async function listOrders(params: OrdersListParams): Promise<OrdersListResult> {
  if (!USE_MOCK) throw notWired();
  const text = params.q?.toLowerCase();
  const filtered = store.filter((order) => {
    if (params.status && params.status !== "all" && order.status !== params.status) return false;
    if (!text) return true;
    return [order.number, order.creator.name, order.creator.email, order.item.title].some((field) => field.toLowerCase().includes(text));
  });
  const from = (params.page - 1) * params.per_page;
  return later({
    data: filtered.slice(from, from + params.per_page),
    meta: { page: params.page, per_page: params.per_page, total: filtered.length },
  });
}

export async function changeOrder(id: string, change: OrderChange): Promise<Order> {
  if (!USE_MOCK) throw notWired();
  const now = new Date().toISOString();
  store = store.map((order) => {
    if (order.id !== id) return order;
    if (change.kind === "cancel") {
      return {
        ...order,
        status: "canceled",
        cancel_reason: change.reason,
        refunded_points: order.cost_points,
        history: [...order.history, { at: now, label: `Cancelado, com ${order.cost_points} pontos devolvidos` }],
      };
    }
    const tracking = change.to === "shipped" ? (change.tracking ?? order.tracking) : order.tracking;
    const label =
      change.to === "shipped" && tracking ? `Enviado pela transportadora ${tracking.carrier} (${tracking.code})` : STATUS_DONE_LABEL[change.to];
    return { ...order, status: change.to, tracking, history: [...order.history, { at: now, label }] };
  });
  return later(store.find((order) => order.id === id) as Order);
}
