/**
 * Consultas do painel de Hype Points do Admin da plataforma: o resumo (números do período e posição de agora) e
 * a lista de quem tem saldo.
 *
 * Contrato: `GET /admin/hype-points/summary?from&to` e `GET /admin/hype-points/balances`
 * (`src/shared/admin-platform.types.ts`, seção 12). A política de cache, de retry e de erro é a de
 * `use-admin-queries`.
 *
 * As duas consultas são independentes: a que falhar mostra o próprio erro sem derrubar a outra.
 *
 * O resumo guarda o resultado do período anterior enquanto o novo carrega (`isPlaceholderData`), como o Dashboard:
 * `in_circulation`, `in_circulation_suspended` e `holders` são posição de agora e NÃO mudam com o período, então a
 * tela não os põe em esqueleto na troca — só os três do período.
 */
import { adminGet, type AdminQuery } from "@/lib/admin/admin-client";
import { periodQuery } from "@/lib/admin/period";
import type { AdminDateRange, AdminHypePointsBalanceRow, AdminHypePointsSummary } from "@/shared/admin-platform.types";

import { adminKeys, cleanAdminParams } from "./admin-query-keys";
import { useAdminList, ADMIN_ITEM_STALE_MS, adminRetry } from "./use-admin-queries";
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";

/** Prefixo de cache de Hype Points: `adminKeys.resource(ADMIN_HYPE_POINTS_RESOURCE)` invalida resumo e lista. */
export const ADMIN_HYPE_POINTS_RESOURCE = "hype-points";

/** `GET /admin/hype-points/summary?from&to`: os seis números, as conferências e a quebra por origem. */
export function useAdminHypePointsSummary(range: AdminDateRange): UseQueryResult<AdminHypePointsSummary, unknown> {
  const params = periodQuery(range);
  return useQuery({
    queryKey: adminKeys.of(ADMIN_HYPE_POINTS_RESOURCE, "summary", cleanAdminParams(params)),
    queryFn: ({ signal }) => adminGet<AdminHypePointsSummary>("/admin/hype-points/summary", params, { signal }),
    placeholderData: keepPreviousData,
    retry: adminRetry,
    refetchOnWindowFocus: false,
    staleTime: ADMIN_ITEM_STALE_MS,
  });
}

/**
 * `GET /admin/hype-points/balances`: quem tem saldo, do maior para o menor. `params` sai de
 * `useAdminListQueryState().params` (página, busca, ordenação). Não leva período: é o saldo de agora.
 */
export function useAdminHypePointsBalances(params: AdminQuery) {
  return useAdminList<AdminHypePointsBalanceRow>({
    resource: ADMIN_HYPE_POINTS_RESOURCE,
    scope: ["balances"],
    path: "/admin/hype-points/balances",
    params,
  });
}
