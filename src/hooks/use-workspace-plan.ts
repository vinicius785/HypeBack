import { useQuery } from "@tanstack/react-query";

import { useWorkspaceQueryKey, withWorkspaceKey } from "@/hooks/use-workspace-query-key";
import { getWorkspacePlan, planAllows } from "@/shared/services/workspace-plan";

/** Plano do workspace atual. Falha na leitura nunca bloqueia nada (vira "liberado"). */
export function useWorkspacePlan() {
  const workspaceId = useWorkspaceQueryKey();
  return useQuery({
    queryKey: withWorkspaceKey(["workspace-plan"], workspaceId),
    queryFn: getWorkspacePlan,
    enabled: !!workspaceId,
    staleTime: 60_000,
    retry: false,
  });
}

/** `true` quando o plano do workspace inclui a funcionalidade (chave cadastrada em Admin > Planos). */
export function usePlanFeature(key: string): boolean {
  const { data } = useWorkspacePlan();
  return planAllows(data, key);
}
