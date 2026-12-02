import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { useWorkspaceQueryKey, withWorkspaceKey } from "@/hooks/use-workspace-query-key";
import { usePlanGate } from "@/hooks/use-workspace-plan";
import {
  CAMPAIGN_INBOX_PAGE_SIZE,
  getCampaignInboxUnread,
  isCampaignInboxUnavailable,
  listCampaignInbox,
  type CampaignInboxPage,
} from "@/shared/services/campaign-inbox";

const retry = (failureCount: number, error: unknown) => !isCampaignInboxUnavailable(error) && failureCount < 2;

/** A caixa única só roda com sessão e workspace, e quando o plano inclui `caixa_campanhas` (o servidor não barra; o front esconde). */
function useInboxEnabled(enabled: boolean): boolean {
  const workspaceId = useWorkspaceQueryKey();
  const planAllows = usePlanGate();
  return enabled && !!workspaceId && planAllows("caixa_campanhas");
}

/** Conversas de todas as campanhas, por última mensagem, de 50 em 50 (`fetchNextPage` carrega mais). */
export function useCampaignInbox(enabled = true) {
  const workspaceId = useWorkspaceQueryKey();
  const on = useInboxEnabled(enabled);
  return useInfiniteQuery<CampaignInboxPage, Error, { pages: CampaignInboxPage[] }, unknown[], number>({
    queryKey: withWorkspaceKey(["campaign-inbox", "list"], workspaceId),
    queryFn: ({ pageParam }) => listCampaignInbox({ page: pageParam, perPage: CAMPAIGN_INBOX_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    enabled: on,
    staleTime: 30_000,
    refetchInterval: (query) => (isCampaignInboxUnavailable(query.state.error) ? false : 60_000),
    retry,
  });
}

/** Selo do botão de chat: mensagens do criador ainda não lidas, em todas as campanhas. */
export function useCampaignInboxUnread(enabled = true) {
  const workspaceId = useWorkspaceQueryKey();
  const on = useInboxEnabled(enabled);
  return useQuery({
    queryKey: withWorkspaceKey(["campaign-inbox", "unread"], workspaceId),
    queryFn: getCampaignInboxUnread,
    enabled: on,
    staleTime: 30_000,
    refetchInterval: (query) => (isCampaignInboxUnavailable(query.state.error) ? false : 60_000),
    retry,
  });
}
