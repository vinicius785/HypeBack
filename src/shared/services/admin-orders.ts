/**
 * Fila dos pedidos de produtos físicos do marketplace. A API ainda não tem essas rotas (MP-3): enquanto isso a
 * fila nasce VAZIA e o que mudar aqui vive só na memória desta aba. Sem pedidos de exemplo de propósito: isto
 * está no ar, e pedido inventado, com nome e endereço de criador, é indistinguível de pedido real. Contrato
 * proposto, para trocar o mock:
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


let store: Order[] = [];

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
