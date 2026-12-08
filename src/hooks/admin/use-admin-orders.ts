/** Fila dos pedidos de produtos físicos do marketplace de Hype Points: lista paginada e mudança de status. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { changeOrder, listOrders } from "@/shared/services/admin-orders";
import type { Order, OrderChange, OrdersListParams } from "@/shared/orders.types";

export const orderKeys = {
  all: ["admin", "hype-points", "orders"] as const,
  list: (params: OrdersListParams) => [...orderKeys.all, params] as const,
};

export function useOrders(params: OrdersListParams) {
  return useQuery({ queryKey: orderKeys.list(params), queryFn: () => listOrders(params), staleTime: 15_000 });
}

export function useOrderChange() {
  const queryClient = useQueryClient();
  return useMutation<Order, unknown, { id: string; change: OrderChange }>({
    mutationFn: ({ id, change }) => changeOrder(id, change),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}
