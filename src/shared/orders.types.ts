/**
 * Pedidos dos produtos físicos do marketplace de Hype Points. O contrato com a API ainda é proposta
 * (ver `services/admin-orders.ts`): os nomes aqui seguem essa proposta.
 *
 * O endereço do criador é dado pessoal: a API só manda para o administrador da plataforma e, para os
 * demais papéis da equipe, vem `null` (ver `Order.address`).
 */

export type OrderStatus = "pending" | "processing" | "shipped" | "delivered" | "canceled";

/** Os status aos quais a fila pode avançar: ninguém volta a "aguardando" nem chega a "cancelado" por aqui. */
export type OrderAdvanceTo = Exclude<OrderStatus, "pending" | "canceled">;

/** Em que ordem a fila anda. `delivered` e `canceled` são pontas: não saem de lá. */
export const ORDER_NEXT: Record<OrderStatus, OrderAdvanceTo | null> = {
  pending: "processing",
  processing: "shipped",
  shipped: "delivered",
  delivered: null,
  canceled: null,
};

/** Um pedido só pode ser cancelado antes de ser entregue. */
export const orderCanBeCanceled = (status: OrderStatus): boolean => status !== "delivered" && status !== "canceled";

export interface OrderCreator {
  id: string;
  name: string;
  email: string;
  phone: string;
  photo?: string | null;
}

export interface OrderAddress {
  zip: string;
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
}

export interface OrderTracking {
  carrier: string;
  code: string;
}

export interface OrderEvent {
  at: string;
  label: string;
}

export interface Order {
  id: string;
  /** Número que a equipe lê e repete ao criador ("PD-1042"). */
  number: string;
  item: { id: string; title: string };
  creator: OrderCreator;
  /** `null` quando quem está vendo não é administrador da plataforma: a API não manda o endereço. */
  address: OrderAddress | null;
  /** Custo em pontos que o criador pagou; o frete já está incluso. */
  cost_points: number;
  status: OrderStatus;
  placed_at: string;
  tracking: OrderTracking | null;
  /** Motivo escrito por quem cancelou. */
  cancel_reason: string | null;
  /** Pontos devolvidos ao criador no cancelamento. */
  refunded_points: number | null;
  history: OrderEvent[];
}

export interface OrdersListParams {
  status?: OrderStatus | "all";
  q?: string;
  page: number;
  per_page: number;
}

export interface OrdersListResult {
  data: Order[];
  meta: { page: number; per_page: number; total: number };
}

/** O que muda num pedido: a fila anda, ou o pedido é cancelado com motivo. */
export type OrderChange =
  | { kind: "advance"; to: OrderAdvanceTo; tracking?: OrderTracking }
  | { kind: "cancel"; reason: string };
