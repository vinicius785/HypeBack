import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useParams } from "@tanstack/react-router";

import type { CampaignContract, ContentMetrics } from "@/shared/types";

/**
 * Dados já prontos que, numa campanha comum, as abas buscariam na API. Em modo só leitura (visão da marca-mãe de uma
 * franquia) a tela entrega tudo de uma vez e as abas não fazem nenhuma consulta da campanha.
 */
export interface CampaignReadOnlyData {
  /** Métricas por conteúdo (o que `useCampaignContentsMetricsMap` traria), chaveadas pelo id do conteúdo. */
  contentsMetrics?: Record<string, ContentMetrics>;
  /** Linhas da aba Contratos (o que `useCampaignContracts` traria). */
  contracts?: CampaignContract[];
}

interface CampaignReadOnlyValue {
  campaignId: string;
  data: CampaignReadOnlyData;
}

const CampaignReadOnlyContext = createContext<CampaignReadOnlyValue | null>(null);

/**
 * Liga o modo SÓ LEITURA das abas reais da campanha (Visão geral, Gerenciamento, Contratos, Métricas e conteúdos).
 * Dentro dele as abas não escrevem nada (nenhuma mutation), não buscam dados da campanha na API (usam `data`), não abrem
 * chat nem cobram, não arrastam cartões e não mostram os botões de ação; ver, filtrar, trocar de etapa e abrir o painel
 * do criador para ler continuam funcionando. O `campaignId` substitui o parâmetro da rota da campanha.
 */
export function CampaignReadOnlyProvider({
  campaignId,
  data,
  children,
}: {
  campaignId: string;
  data: CampaignReadOnlyData;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ campaignId, data }), [campaignId, data]);
  return <CampaignReadOnlyContext.Provider value={value}>{children}</CampaignReadOnlyContext.Provider>;
}

const NO_DATA: CampaignReadOnlyData = {};

/** `readOnly` é `true` só dentro de `CampaignReadOnlyProvider`; fora dele as abas funcionam como sempre. */
export function useCampaignReadOnly(): { readOnly: boolean; campaignId: string | null; data: CampaignReadOnlyData } {
  const ctx = useContext(CampaignReadOnlyContext);
  return ctx ? { readOnly: true, campaignId: ctx.campaignId, data: ctx.data } : { readOnly: false, campaignId: null, data: NO_DATA };
}

/**
 * Id da campanha que a aba mostra: o do provider só leitura ou, numa campanha comum, o parâmetro `$campaignId` da rota.
 * (`strict: false` para não exigir a rota da campanha quando a aba está dentro de outra tela, como a de Franquias.)
 */
export function useCampaignTabId(): string {
  const { campaignId: readOnlyId } = useCampaignReadOnly();
  const params = useParams({ strict: false }) as { campaignId?: string };
  return readOnlyId ?? params.campaignId ?? "";
}
