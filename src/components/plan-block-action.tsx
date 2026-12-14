import { useEffect } from "react";

import { useWorkspaceContext } from "@/contexts/workspace-context";
import { setPlanBlockAction } from "@/lib/plan-limit-notice";
import { canManagePlan, openPlanOnSite } from "@/lib/plan-site";

/**
 * Põe o botão "Gerenciar plano" no aviso de bloqueio por plano — e só para quem pode mexer no plano.
 *
 * Não desenha nada. Existe porque o aviso é um interceptador de `fetch` instalado no arranque, fora do React:
 * ele não tem como saber quem está logado nem em qual marca. Esta peça, que vive dentro do WorkspaceProvider,
 * sabe — então liga a ação quando cabe e a desliga quando não cabe mais (outra marca, outro papel, saída).
 *
 * Sem ela, o aviso volta a ser só texto, como sempre foi.
 */
export function PlanBlockAction() {
  const { selectedWorkspace } = useWorkspaceContext();
  const pode = canManagePlan(selectedWorkspace?.role, selectedWorkspace?.account_type === "agency");

  useEffect(() => {
    setPlanBlockAction(pode ? () => void openPlanOnSite() : null);
    return () => setPlanBlockAction(null);
  }, [pode]);

  return null;
}
