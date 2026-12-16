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
  // String na posição em que a lista põe um objeto: nunca coincidem, e o prefixo `all` invalida as duas juntas.
  openCount: () => [...communityReportKeys.all, "open-count"] as const,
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

/**
 * Só o NÚMERO de denúncias abertas, para o selo do item no menu.
 *
 * Não há rota de contagem, e não precisa: a fila pedida com `per_page: 1` devolve o total no `meta`, então vem
 * uma denúncia no corpo em vez da lista inteira. Isto roda em toda página do Admin — daí o `staleTime` largo. Sem `refetchInterval`: a barra lateral fica
 * montada enquanto se navega pelo Admin, então nada aqui remonta; o número se refaz quando a fila é mexida
 * (as mutações invalidam o prefixo) e quando a janela volta ao foco. Fila de 24 h não precisa de mais.
 */
export function useOpenReportsCount(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: communityReportKeys.openCount(),
    queryFn: ({ signal }) =>
      adminGetEnvelope<CommunityReport[], CommunityReportsMeta>(REPORTS, { status: "open", page: 1, per_page: 1 }, { signal }),
    // Sem `meta` não há número: o selo some, em vez de mostrar um zero que o servidor não disse.
    select: (envelope) => envelope.meta?.total,
    enabled: options.enabled ?? true,
    staleTime: 60_000,
  });
}
