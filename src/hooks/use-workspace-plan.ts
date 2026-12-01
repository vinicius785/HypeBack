import { useQuery } from "@tanstack/react-query";

import { useWorkspaceContext } from "@/contexts/workspace-context";
import { useWorkspaceQueryKey, withWorkspaceKey } from "@/hooks/use-workspace-query-key";
import { getWorkspacePlan, planAllows, planConfigAllows } from "@/shared/services/workspace-plan";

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

/**
 * Pergunta "o plano deste workspace inclui X?". Agência fica fora dos planos (a regra vale só para marca e criador): a API pode
 * devolvê-la como Free, mas aqui ela nunca é barrada. `strict` ignora o interruptor `enforced` da API e segue só o que o Admin
 * configurou, para o que só deve aparecer quando o plano inclui (Franquias).
 */
export function usePlanGate() {
  const { data } = useWorkspacePlan();
  const { selectedWorkspace } = useWorkspaceContext();
  const isAgency = selectedWorkspace?.account_type === "agency";
  return (key: string, options: { strict?: boolean } = {}): boolean => {
    if (isAgency) return true;
    return options.strict ? planConfigAllows(data, key) : planAllows(data, key);
  };
}

/** `true` quando o plano do workspace inclui a funcionalidade (chave cadastrada em Admin > Planos). */
export function usePlanFeature(key: string): boolean {
  return usePlanGate()(key);
}
