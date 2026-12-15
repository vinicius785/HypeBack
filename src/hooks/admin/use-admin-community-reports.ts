/**
 * Fila de denúncias da Comunidade. Três rotas: listar, resolver ou dispensar, e remover o conteúdo denunciado.
 *
 * A ordem vem pronta do servidor — abertas primeiro, a que vence antes no topo — e `overdue` também. Nada disso
 * se recalcula aqui: o relógio que vale é o do servidor.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { adminGetEnvelope, adminPatchPlain, adminPostPlain } from "@/lib/admin/admin-client";
import type { CommunityReport, CommunityReportsMeta, ReportAction, ReportStatus } from "@/shared/community-reports.types";

const REPORTS = "/admin/community/reports";

export interface ReportsListParams {
  status: ReportStatus | "all";
  page: number;
  per_page: number;
}

export const communityReportKeys = {
  all: ["admin", "community", "reports"] as const,
  list: (params: ReportsListParams) => [...communityReportKeys.all, params] as const,
};

export function useCommunityReports(params: ReportsListParams) {
  return useQuery({
    queryKey: communityReportKeys.list(params),
    queryFn: ({ signal }) =>
      adminGetEnvelope<CommunityReport[], CommunityReportsMeta>(
        REPORTS,
        // "all" é jeito da tela, não da API: sem filtro, o servidor devolve todas.
        { status: params.status === "all" ? undefined : params.status, page: params.page, per_page: params.per_page },
        { signal },
      ),
    staleTime: 15_000,
  });
}

export function useReportActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: communityReportKeys.all });
  return {
    /** Tira a denúncia da fila: resolvida (`actioned`) ou dispensada (`dismissed`), com o que a equipe fez. */
    resolve: useMutation<CommunityReport, unknown, { id: string; status: "actioned" | "dismissed"; action?: ReportAction }>({
      mutationFn: ({ id, status, action }) => adminPatchPlain<CommunityReport>(`${REPORTS}/${encodeURIComponent(id)}`, { status, action }),
      onSuccess: refresh,
    }),
    /** Remover o conteúdo denunciado e resolver as denúncias sobre ele. Aula não é apagada por aqui. */
    removeContent: useMutation<unknown, unknown, string>({
      mutationFn: (id) => adminPostPlain(`${REPORTS}/${encodeURIComponent(id)}/remove-content`),
      onSuccess: refresh,
    }),
  };
}
