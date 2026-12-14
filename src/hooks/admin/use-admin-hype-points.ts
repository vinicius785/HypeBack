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
import { adminGet, adminPost, type AdminQuery } from "@/lib/admin/admin-client";
import { periodQuery } from "@/lib/admin/period";
import type {
  AdminDateRange,
  AdminHypePointsBalanceRow,
  AdminHypePointsGrant,
  AdminHypePointsGrantBody,
  AdminHypePointsSummary,
} from "@/shared/admin-platform.types";

import { adminKeys, cleanAdminParams } from "./admin-query-keys";
import { useAdminMutation } from "./use-admin-mutation";
import { ADMIN_AUDIT_RESOURCE, ADMIN_USERS_RESOURCE } from "./use-admin-users";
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

/**
 * `POST /admin/hype-points/grants`: manda 25, 50 ou 100 Hype Points de cortesia para uma pessoa, com motivo.
 *
 * A idempotência vem de `useAdminMutation`: mesmo corpo → mesma `Idempotency-Key`, então o clique duplo e o
 * reenvio depois de uma queda de rede são a MESMA intenção e o servidor credita uma vez só. A chave só troca
 * depois de um sucesso — duas cortesias iguais de propósito, uma depois da outra, são dois créditos, como
 * deve ser.
 *
 * Invalida: o painel de Hype Points (o crédito entra no resumo e na lista de saldos), a conta (a linha do
 * tempo dela ganha a ação) e as trilhas de atividade e auditoria.
 */
export function useGrantHypePoints(userId: number) {
  return useAdminMutation<AdminHypePointsGrant, Omit<AdminHypePointsGrantBody, "user_id">>({
    mutationFn: (body, idempotencyKey) =>
      adminPost<AdminHypePointsGrant>("/admin/hype-points/grants", { ...body, user_id: userId }, { idempotencyKey }),
    // `user_id` vai no corpo mas não nas variáveis: sem ele aqui, o cartão reaproveitado para OUTRA pessoa
    // (a rota muda com o diálogo aberto) reusaria a chave da anterior com um corpo diferente.
    fingerprint: (body) => JSON.stringify({ ...body, user_id: userId }),
    invalidate: [
      adminKeys.resource(ADMIN_HYPE_POINTS_RESOURCE),
      adminKeys.resource(ADMIN_USERS_RESOURCE),
      adminKeys.resource(ADMIN_AUDIT_RESOURCE),
      adminKeys.of("activity"),
    ],
  });
}
