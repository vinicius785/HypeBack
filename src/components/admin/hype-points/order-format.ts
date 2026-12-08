/** Como a fila de pedidos escreve status, endereço e o nome de cada passo. */
import type { AdminBadgeTone } from "@/components/admin/platform";
import type { OrderAddress, OrderAdvanceTo, OrderStatus } from "@/shared/orders.types";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Aguardando",
  processing: "Em separação",
  shipped: "Enviado",
  delivered: "Entregue",
  canceled: "Cancelado",
};

export const ORDER_STATUS_TONE: Record<OrderStatus, AdminBadgeTone> = {
  pending: "warn",
  processing: "neutral",
  shipped: "brand",
  delivered: "ok",
  canceled: "muted",
};

/** Opções do filtro de status, na ordem em que a fila anda. */
export const ORDER_STATUS_OPTIONS = [
  { value: "all", label: "Todos os status" },
  ...(["pending", "processing", "shipped", "delivered", "canceled"] as const).map((status) => ({
    value: status,
    label: ORDER_STATUS_LABEL[status],
  })),
];

/** Como o aviso de sucesso nomeia o passo já dado ("Pedido PD-1042 enviado."). */
export const ORDER_DONE_LABEL: Record<OrderAdvanceTo, string> = {
  processing: "separado",
  shipped: "enviado",
  delivered: "entregue",
};

/** O botão que leva o pedido ao próximo passo. */
export const ORDER_ADVANCE_LABEL: Record<OrderAdvanceTo, string> = {
  processing: "Separar",
  shipped: "Enviar",
  delivered: "Marcar entregue",
};

/** Endereço em duas linhas, do jeito que se escreve numa etiqueta. */
export function addressLines(address: OrderAddress): [string, string] {
  const first = [`${address.street}, ${address.number}`, address.complement].filter(Boolean).join(" · ");
  return [first, `${address.district} · ${address.city}/${address.state} · CEP ${address.zip}`];
}
