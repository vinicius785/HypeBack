import { useState } from "react";

import { I } from "@/components/prototype/ui";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { openPlanOnSite } from "@/lib/plan-site";
import type { WorkspacePlan } from "@/shared/services/workspace-plan";
import { formatDateOrInstantPtBr } from "@/shared/utils/civil-date";

import { SettingsSection } from "./settings-section";

import "@/styles/settings.css";

/**
 * De onde veio o plano, em uma linha. `ends_at` só aparece na concessão da Hype: no contrato, para a assinatura
 * do site o campo ainda não tem significado firmado, e mostrá-lo seria prometer uma data que ninguém garantiu.
 */
function originText(plan: WorkspacePlan): string {
  if (plan.source === "site") return "Assinatura contratada no site.";
  if (plan.source === "manual") {
    const ate = formatDateOrInstantPtBr(plan.ends_at);
    return ate ? `Plano liberado pela Hype, até ${ate}.` : "Plano liberado pela Hype.";
  }
  return "É o plano de entrada, sem assinatura.";
}

/**
 * O plano da marca e o caminho para o site, onde a assinatura é contratada e alterada.
 *
 * O código vale 60 segundos e é de uso único, então ele é pedido NO CLIQUE — nunca guardado para depois.
 */
export function PlanSection() {
  const { data, isLoading, isError, refetch } = useWorkspacePlan();
  const [abrindo, setAbrindo] = useState(false);

  async function abrirNoSite() {
    setAbrindo(true);
    try {
      await openPlanOnSite();
    } finally {
      setAbrindo(false);
    }
  }

  // Montado desde o começo e desabilitado só enquanto carrega, como o botão da seção vizinha. NÃO depende de
  // `data`: o código vem do workspace do cabeçalho, não do plano lido — se a leitura falhar, quem paga ainda
  // precisa alcançar a assinatura dele.
  const acao = (
    <button type="button" className="btn out st-btn" disabled={isLoading || abrindo} onClick={() => void abrirNoSite()}>
      <I n="external" cls="sm" />
      {abrindo ? "Abrindo…" : "Gerenciar plano"}
    </button>
  );

  return (
    <SettingsSection
      id="st-plan"
      title="Plano"
      description="O plano da sua marca. A assinatura é contratada e alterada no site."
      action={acao}
    >
      {isLoading ? (
        <p className="st-note">Carregando o plano…</p>
      ) : isError || !data ? (
        <p className="st-note" role="alert">
          Não foi possível carregar o plano.{" "}
          <button type="button" className="st-link" onClick={() => void refetch()}>
            Tentar de novo
          </button>
        </p>
      ) : (
        <div className="st-plan-cur">
          <b>{data.plan.name}</b>
          <p>{originText(data)}</p>
        </div>
      )}
    </SettingsSection>
  );
}
