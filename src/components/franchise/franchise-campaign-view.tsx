import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { CampaignHeader } from "@/components/campaign-header";
import { NEEDME, toFlowParticipants } from "@/components/campaign-tabs/campaign-flow";
import { ContractsTab } from "@/components/campaign-tabs/contracts-tab";
import { ManagementTab } from "@/components/campaign-tabs/management-tab";
import { MetricsTab } from "@/components/campaign-tabs/metrics-tab";
import { OverviewTab } from "@/components/campaign-tabs/overview-tab";
import { CampaignReadOnlyProvider } from "@/components/campaign-tabs/read-only-context";
import { I } from "@/components/prototype/ui";
import { useFranchiseCampaignDetail } from "@/hooks/use-franchise";
import type { FranchiseCampaignDetail, FranchiseUnit } from "@/shared/services/franchise";

import "@/styles/franchise.css";

/** As mesmas chaves de aba da campanha do workspace (`campaigns.$campaignId.tsx`). */
type TabId = "dashboard" | "management" | "contracts" | "metrics";
type TopTab = "overview" | "manage" | "gest";

const STATUS_LABEL = { active: "Ativa", finished: "Finalizada" } as const;
/**
 * Subabas de Gestão na franquia. "Comunidade" fica de fora: ela é inteira feita de consultas e ações ao vivo (grupos,
 * publicações, membros e convites da API do workspace), sem nada que o adaptador de franquias entregue para só olhar.
 */
const GEST_IDS = ["contracts", "metrics"] as const;
const GEST_LABEL: Record<(typeof GEST_IDS)[number], string> = { contracts: "Contratos", metrics: "Métricas e conteúdos" };

/** As abas REAIS da campanha, em modo só leitura, com os dados da unidade. */
function ReadOnlyTabs({ c, activeTab, onGoBoard }: { c: FranchiseCampaignDetail; activeTab: TabId; onGoBoard: () => void }) {
  const flow = useMemo(() => toFlowParticipants(c.participants), [c.participants]);
  switch (activeTab) {
    case "dashboard":
      return (
        <OverviewTab
          participants={flow}
          isLoading={false}
          progress={c.progress}
          reach={c.reach}
          engagement={c.engagement_pct}
          phases={c.phases}
          onGoTile={onGoBoard}
          onRemind={() => undefined}
        />
      );
    case "management":
      return (
        <ManagementTab
          participants={c.participants}
          paymentType={c.payment_method}
          progress={c.progress}
          phases={c.phases}
          phasesWithFormats={c.phases}
        />
      );
    case "contracts":
      return (
        <ContractsTab
          influencers={c.participants.map((p) => ({
            id: p.id,
            user_id: p.user_id,
            name: p.name,
            avatar: p.avatar,
            username: p.username,
            socialNetwork: p.social_network ?? p.social_networks?.[0]?.type,
            status: p.status,
          }))}
        />
      );
    case "metrics":
      return (
        <MetricsTab
          contents={c.contents}
          campaignPhases={c.phases}
          identifiedPosts={c.identified_posts}
          topCities={c.top_cities}
          audienceByAge={c.audience_by_age}
          contentsMetrics={c.contents_metrics}
        />
      );
  }
}

/**
 * Uma campanha da unidade, IDÊNTICA à campanha de um workspace comum (a barra de volta, o cabeçalho com a capa e o status
 * e as abas reais Visão geral, Gerenciamento e Gestão), mas SÓ PARA VISUALIZAR: as abas rodam dentro de
 * `CampaignReadOnlyProvider`, sem publicar, editar, excluir, compartilhar, arrastar, aprovar, pagar, cobrar nem abrir chat.
 * Os dados vêm do adaptador de franquias (`shared/services/franchise.ts`), já na forma que as abas esperam.
 */
export function FranchiseCampaignView({ unit, campaignId, onBack }: { unit: FranchiseUnit; campaignId: string; onBack: () => void }) {
  const q = useFranchiseCampaignDetail(unit.id, campaignId);
  const c = q.data;
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const tabsRef = useRef<HTMLElement>(null);
  const readOnlyData = useMemo(() => ({ contentsMetrics: c?.contents_metrics, contracts: c?.contracts }), [c]);
  const needMeCount = useMemo(() => (c ? toFlowParticipants(c.participants).filter((p) => NEEDME.includes(p.column)).length : 0), [c]);

  const topTab: TopTab = activeTab === "dashboard" ? "overview" : (GEST_IDS as readonly string[]).includes(activeTab) ? "gest" : "manage";
  const pickTop = (t: TopTab) => setActiveTab(t === "overview" ? "dashboard" : t === "manage" ? "management" : GEST_IDS[0]);

  // O indicador deslizante das abas principais (o mesmo da campanha do workspace).
  useLayoutEffect(() => {
    const root = tabsRef.current;
    const on = root?.querySelector<HTMLElement>("button[data-dtab].on");
    const ind = root?.querySelector<HTMLElement>(".ind");
    if (!on || !ind) return;
    ind.style.width = `${on.offsetWidth}px`;
    ind.style.transform = `translateX(${on.offsetLeft}px)`;
  });

  // O brilho que desliza até a aba sob o mouse (igual à campanha do workspace).
  const glideTo = (e: React.MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget;
    const host = b.closest<HTMLElement>(".dsub") ?? b.closest<HTMLElement>(".dtabs");
    if (!host) return;
    host.style.setProperty("--hx", `${b.offsetLeft}px`);
    host.style.setProperty("--hw", `${b.offsetWidth}px`);
    host.style.setProperty("--ho", "1");
  };
  const glideOff = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty("--ho", "0");
  };

  return (
    <div className="mx-auto flex h-full max-w-[1180px] flex-col">
      <div className="flex-1 pb-6">
        <div className="pv">
          <div className="wrap" style={{ maxWidth: "none" }}>
            <div className="top">
              <nav className="crumb" aria-label="Navegação">
                <button type="button" className="crumb-back" onClick={onBack}>
                  <I n="back" cls="sm" />
                  Campanhas
                </button>
              </nav>
            </div>

            {q.isLoading ? (
              <p className="fr-note" role="status">Carregando campanha…</p>
            ) : q.error ? (
              <p className="fr-note" role="alert">Não foi possível carregar agora. Tente de novo em instantes.</p>
            ) : !c ? (
              <p className="fr-note">Esta campanha não está disponível.</p>
            ) : (
              <CampaignHeader
                readOnly
                title={c.title}
                description={c.description}
                banner={c.banner}
                status={c.status}
                statusLabel={STATUS_LABEL[c.status]}
                canWrite={false}
                checking={false}
                hasPublished={false}
                onPublish={() => undefined}
                onUnpublish={() => undefined}
                onCheckPublications={() => undefined}
                onEdit={() => undefined}
                onOpenInvite={() => undefined}
                onShare={() => undefined}
              >
                <nav className="dtabs" ref={tabsRef} aria-label="Seções da campanha" onMouseLeave={glideOff}>
                  <i className="ind" />
                  {(
                    [
                      ["overview", "Visão geral"],
                      ["manage", "Gerenciamento"],
                      ["gest", "Gestão"],
                    ] as const
                  ).map(([id, label]) => (
                    <span key={id} style={{ display: "contents" }}>
                      <button
                        type="button"
                        data-dtab={id}
                        className={topTab === id ? "on" : ""}
                        aria-pressed={topTab === id}
                        onMouseEnter={glideTo}
                        onClick={() => pickTop(id)}
                      >
                        {label}
                        {id === "manage" && needMeCount > 0 ? <em>{needMeCount}</em> : null}
                      </button>
                      {id === "gest" ? (
                        <span className={`dsub ${topTab === "gest" ? "open" : ""}`} onMouseLeave={glideOff}>
                          {GEST_IDS.map((k, j) => (
                            <button
                              key={k}
                              type="button"
                              className={activeTab === k ? "sel" : ""}
                              style={{ ["--j" as string]: j }}
                              onMouseEnter={glideTo}
                              onClick={() => setActiveTab(k)}
                            >
                              {GEST_LABEL[k]}
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </nav>
              </CampaignHeader>
            )}
          </div>
        </div>

        {c ? (
          <div className="mt-7">
            <CampaignReadOnlyProvider campaignId={c.id} data={readOnlyData}>
              <ReadOnlyTabs c={c} activeTab={activeTab} onGoBoard={() => setActiveTab("management")} />
            </CampaignReadOnlyProvider>
          </div>
        ) : null}
      </div>
    </div>
  );
}
