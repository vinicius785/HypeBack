/**
 * Consultas do dashboard de crescimento (`/admin/dashboard/growth/*`): uma por bloco, todas independentes (uma que falha
 * mostra o próprio erro sem derrubar as outras) e na política do Admin de `use-admin-queries` (sem retry em 4xx, sem
 * `refetchOnWindowFocus`).
 *
 * São fotos de agora, calculadas no servidor com cache de 5 minutos: aqui o dado vale 5 minutos e não se atualiza sozinho.
 * As chaves ficam sob `['admin','platform','growth', …]`.
 */
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";

import { adminGetStamped } from "@/lib/admin/admin-client";
import type {
  GrowthActive,
  GrowthGranularity,
  GrowthProfile,
  GrowthStamped,
  GrowthTimeline,
} from "@/shared/admin-growth.types";

import { adminKeys } from "./admin-query-keys";
import { adminRetry } from "./use-admin-queries";

export const GROWTH_STALE_MS = 5 * 60_000;
const BASE_PATH = "/admin/dashboard/growth";

export const GROWTH_PERIODS_MIN = 1;
export const GROWTH_PERIODS_MAX = 36;

type Options = { enabled?: boolean };

function useGrowth<T>(
  name: string,
  params: Record<string, string | number> | undefined,
  { enabled = true }: Options,
  keepPrevious = false,
): UseQueryResult<GrowthStamped<T>, unknown> {
  return useQuery({
    queryKey: adminKeys.of("growth", name, params ?? {}),
    queryFn: ({ signal }) => adminGetStamped<T>(`${BASE_PATH}/${name}`, params, { signal }),
    enabled,
    retry: adminRetry,
    refetchOnWindowFocus: false,
    staleTime: GROWTH_STALE_MS,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  });
}

/** `growth/active`: ativos em 24h, 7, 15, 30 e 90 dias. */
export const useGrowthActive = (o: Options = {}) => useGrowth<GrowthActive>("active", undefined, o);

/** `growth/timeline`: do mais antigo ao mais novo; trocar a granularidade mantém o gráfico anterior até o novo chegar. */
export function useGrowthTimeline(granularity: GrowthGranularity, periods: number, o: Options = {}) {
  const clamped = Math.min(GROWTH_PERIODS_MAX, Math.max(GROWTH_PERIODS_MIN, Math.round(periods)));
  return useGrowth<GrowthTimeline>("timeline", { granularity, periods: clamped }, o, true);
}

/** `growth/profile`. */
export const useGrowthProfile = (o: Options = {}) => useGrowth<GrowthProfile>("profile", undefined, o);
