import {
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
} from "@tanstack/react-query";

import {
  getCampaignConsumption,
  getCpmSpend,
  getMovements,
  type CampaignConsumptionFilters,
  type CpmSpendFilters,
  type MovementsFilters,
  type MovementsResponse,
} from "@/shared/services/balance-movements";
import { getWorkspaceId } from "@/lib/utils/api";

/**
 * Hooks de leitura para a página /financial.
 *
 * - `useMovements` usa `useInfiniteQuery` (cursor keyset) para "Carregar mais".
 * - Caches conservadores: histórico/consumo tendem a mudar com socket (futuro).
 * - Retry desligado em `enabled: false` quando não há workspace.
 */

/**
 * Repetição das leituras do financeiro: uma tentativa a mais, exceto 401/403/404, que não mudam ao repetir (sem a permissão
 * `financial_read` a API responde 403 de novo).
 */
export function retryFinancialRead(failureCount: number, error: Error): boolean {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401 || status === 403 || status === 404) return false;
  return failureCount < 1;
}

export const BALANCE_MOVEMENTS_QUERY_KEYS = {
  all: ["balance-movements"] as const,
  movements: (workspaceId: string, filters: MovementsFilters) =>
    [
      ...BALANCE_MOVEMENTS_QUERY_KEYS.all,
      "movements",
      workspaceId,
      filters,
    ] as const,
  campaignConsumption: (
    workspaceId: string,
    filters: CampaignConsumptionFilters,
  ) =>
    [
      ...BALANCE_MOVEMENTS_QUERY_KEYS.all,
      "campaign-consumption",
      workspaceId,
      filters,
    ] as const,
  cpmSpend: (workspaceId: string, filters: CpmSpendFilters) =>
    [
      ...BALANCE_MOVEMENTS_QUERY_KEYS.all,
      "cpm-spend",
      workspaceId,
      filters,
    ] as const,
};

// ---------------------------------------------------------------------------
// Movements (infinite — cursor keyset)
// ---------------------------------------------------------------------------

type MovementsFiltersNoCursor = Omit<MovementsFilters, "cursor">;

export function useMovements(filters: MovementsFiltersNoCursor = {}) {
  const workspaceId = getWorkspaceId() ?? "";

  return useInfiniteQuery<
    MovementsResponse,
    Error,
    InfiniteData<MovementsResponse>,
    ReturnType<typeof BALANCE_MOVEMENTS_QUERY_KEYS.movements>,
    string | null
  >({
    queryKey: BALANCE_MOVEMENTS_QUERY_KEYS.movements(workspaceId, filters),
    queryFn: ({ pageParam }) =>
      getMovements(workspaceId, { ...filters, cursor: pageParam }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.next_cursor,
    enabled: !!workspaceId,
    staleTime: 15_000,
    retry: retryFinancialRead,
  });
}

// ---------------------------------------------------------------------------
// Campaign consumption
// ---------------------------------------------------------------------------

export function useCampaignConsumption(
  filters: CampaignConsumptionFilters = {},
) {
  const workspaceId = getWorkspaceId() ?? "";
  return useQuery({
    queryKey: BALANCE_MOVEMENTS_QUERY_KEYS.campaignConsumption(
      workspaceId,
      filters,
    ),
    queryFn: () => getCampaignConsumption(workspaceId, filters),
    enabled: !!workspaceId,
    staleTime: 30_000,
    retry: retryFinancialRead,
  });
}

// ---------------------------------------------------------------------------
// CPM spend
// ---------------------------------------------------------------------------

export function useCpmSpend(filters: CpmSpendFilters = {}) {
  const workspaceId = getWorkspaceId() ?? "";
  return useQuery({
    queryKey: BALANCE_MOVEMENTS_QUERY_KEYS.cpmSpend(workspaceId, filters),
    queryFn: () => getCpmSpend(workspaceId, filters),
    enabled: !!workspaceId,
    staleTime: 60_000,
    retry: retryFinancialRead,
  });
}
