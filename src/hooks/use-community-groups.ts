import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";

import { GROUPS_KEY } from "@/components/campaign-tabs/groups-tab";
import { useCampaigns } from "@/hooks/use-campaigns";
import { listCampaignGroups, type CampaignCommunityGroup } from "@/shared/services/campaign-groups";

/** Teto de campanhas consultadas de uma vez na visão geral (uma chamada por campanha). */
export const COMMUNITY_CAMPAIGN_LIMIT = 50;

export interface CommunityGroupRow {
  campaignId: string;
  campaignTitle: string;
  /** `undefined` enquanto carrega; vazio = a campanha ainda não tem grupo. */
  groups: CampaignCommunityGroup[] | undefined;
  failed: boolean;
}

/**
 * Grupos de todas as campanhas do workspace, para a visão geral da Comunidade. Usa a mesma chave de cache da tela de
 * grupos de uma campanha, então criar ou editar lá atualiza aqui.
 */
export function useCommunityGroups(enabled: boolean) {
  const campaigns = useCampaigns({ enabled });
  const list = useMemo(() => (campaigns.data ?? []).slice(0, COMMUNITY_CAMPAIGN_LIMIT), [campaigns.data]);
  const results = useQueries({
    queries: list.map((campaign) => ({
      queryKey: GROUPS_KEY(campaign.id),
      queryFn: () => listCampaignGroups(campaign.id),
      enabled,
      staleTime: 30_000,
    })),
  });

  const rows: CommunityGroupRow[] = list.map((campaign, index) => ({
    campaignId: campaign.id,
    campaignTitle: campaign.title,
    groups: results[index]?.data,
    failed: results[index]?.isError ?? false,
  }));
  const groupCount = rows.reduce((sum, row) => sum + (row.groups?.length ?? 0), 0);
  const memberCount = rows.reduce((sum, row) => sum + (row.groups ?? []).reduce((acc, g) => acc + g.members_count, 0), 0);

  return {
    rows,
    groupCount,
    memberCount,
    totalCampaigns: campaigns.data?.length ?? 0,
    truncated: (campaigns.data?.length ?? 0) > COMMUNITY_CAMPAIGN_LIMIT,
    isLoading: campaigns.isLoading || results.some((r) => r.isLoading),
  };
}
