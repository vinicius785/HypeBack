/** Estoque de códigos de cupom de um item do marketplace: lista paginada, importação em lote e exclusão. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { deleteCoupon, importCoupons, listCoupons } from "@/shared/services/admin-coupons";
import type { CouponImportResult, CouponListParams } from "@/shared/coupons.types";

export const couponKeys = {
  all: ["admin", "hype-points", "coupons"] as const,
  item: (itemId: string) => [...couponKeys.all, itemId] as const,
  list: (params: CouponListParams) => [...couponKeys.item(params.item_id), params] as const,
};

export function useCoupons(params: CouponListParams, enabled = true) {
  return useQuery({ queryKey: couponKeys.list(params), queryFn: () => listCoupons(params), staleTime: 15_000, enabled });
}

export function useCouponMutations(itemId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: couponKeys.item(itemId) });
  return {
    importCodes: useMutation<CouponImportResult, unknown, string[]>({ mutationFn: (codes) => importCoupons(itemId, codes), onSuccess: refresh }),
    remove: useMutation<void, unknown, string>({ mutationFn: (couponId) => deleteCoupon(itemId, couponId), onSuccess: refresh }),
  };
}
