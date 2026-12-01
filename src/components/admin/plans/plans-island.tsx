import { AdminIsland } from "@/components/admin/platform";
import { useAdminPlanFeatures, useAdminPlansAll } from "@/hooks/admin/use-admin-plans";
import type { AdminPlanAudience } from "@/shared/admin-plans.types";

import "@/styles/admin-notifications.css";

export type PlansTab = "matrix" | "features" | "audit";

const TABS: ReadonlyArray<{ id: PlansTab; label: string }> = [
  { id: "matrix", label: "Regras por plano" },
  { id: "features", label: "Funcionalidades" },
  { id: "audit", label: "Auditoria" },
];

const SEGMENTS: ReadonlyArray<{ id: AdminPlanAudience; label: string }> = [
  { id: "workspace", label: "Marcas" },
  { id: "user", label: "Criadores" },
];

interface Props {
  tab: PlansTab;
  onTab: (tab: PlansTab) => void;
  value: AdminPlanAudience;
  onChange: (audience: AdminPlanAudience) => void;
}

/**
 * "Ilha" (padrão Dynamic Island, igual à dos Pop-ups e das Notificações) dos Planos: fechada, traz as seções à esquerda (Regras, Funcionalidades, Auditoria) e o público à direita
 * (Marcas ou Criadores, com quantos planos cada um tem); aberta, a folha branca resume o público escolhido (planos, funcionalidades
 * e regras definidas).
 */
export function AdminPlansIsland({ tab, onTab, value, onChange }: Props) {
  const workspace = useAdminPlansAll("workspace");
  const user = useAdminPlansAll("user");
  const features = useAdminPlanFeatures(value);
  const current = value === "workspace" ? workspace : user;
  const plans = current.data;
  const rules = plans ? plans.reduce((sum, plan) => sum + plan.rules.length, 0) : null;
  const active = plans ? plans.filter((plan) => plan.active).length : null;
  const counts = { workspace: workspace.data?.length ?? null, user: user.data?.length ?? null };

  return (
    <AdminIsland
      ariaLabel="Resumo dos planos"
      className="isl-n"
      sheetLabel="Números dos planos"
      chevronLabel={{ open: "Abrir o resumo", close: "Fechar o resumo" }}
      start={
        <div className="isl-segs" role="group" aria-label="Seções dos planos">
          {TABS.map((item) => (
            <button key={item.id} type="button" className="isl-seg" aria-pressed={item.id === tab} onClick={() => onTab(item.id)}>
              <i aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </div>
      }
      end={
        <div className="isl-segs" role="group" aria-label="Público dos planos">
          {SEGMENTS.map((segment) => (
            <button key={segment.id} type="button" className="isl-seg" aria-pressed={segment.id === value} onClick={() => onChange(segment.id)}>
              <i aria-hidden="true" />
              {segment.label}
              <em>{counts[segment.id] ?? "—"}</em>
            </button>
          ))}
        </div>
      }
      sheet={
        <div className="adm-ntf-sheet">
          <div>
            <small>Planos</small>
            <b>{plans ? plans.length : "—"}</b>
            <span>{active != null ? `${active} ${active === 1 ? "ativo" : "ativos"}` : "Carregando…"}</span>
          </div>
          <div>
            <small>Funcionalidades</small>
            <b>{features.data ? features.data.length : "—"}</b>
            <span>{value === "workspace" ? "Cadastradas para marcas" : "Cadastradas para criadores"}</span>
          </div>
          <div>
            <small>Regras definidas</small>
            <b>{rules ?? "—"}</b>
            <span>Sem regra, a funcionalidade fica liberada</span>
          </div>
        </div>
      }
    />
  );
}
