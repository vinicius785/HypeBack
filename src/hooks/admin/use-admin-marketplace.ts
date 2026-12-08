/** Itens do marketplace de Hype Points: lista e criar, editar e excluir. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { createMarketItem, deleteMarketItem, listMarketItems, updateMarketItem } from "@/shared/services/admin-marketplace";
import type { MarketItem, MarketItemBody } from "@/shared/marketplace.types";

export const marketKeys = { items: ["admin", "hype-points", "items"] as const };

export function useMarketItems() {
  return useQuery({ queryKey: marketKeys.items, queryFn: listMarketItems, staleTime: 15_000 });
}

export function useMarketItemMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: marketKeys.items });
  return {
    create: useMutation<MarketItem, unknown, MarketItemBody>({ mutationFn: createMarketItem, onSuccess: refresh }),
    update: useMutation<MarketItem, unknown, { id: string; body: MarketItemBody }>({
      mutationFn: ({ id, body }) => updateMarketItem(id, body),
      onSuccess: refresh,
    }),
    remove: useMutation<void, unknown, string>({ mutationFn: deleteMarketItem, onSuccess: refresh }),
  };
}
