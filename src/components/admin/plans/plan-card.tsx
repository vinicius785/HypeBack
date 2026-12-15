import { useId, useState } from "react";

import { AdminBadge, AdminConfirmDialog, AdminKeyValueList, AdminSection, adminErrorMessage, adminToast, type AdminConfirmValues, type AdminKeyValueItem } from "@/components/admin/platform";
import { useAdminPlanFeatures, useAdminPlans, useAdminSubjectPlan, useGrantPlan, useRevokePlan } from "@/hooks/admin/use-admin-plans";
import { formatDate, formatDateTime } from "@/lib/admin/format";
import type { AdminPlanAudience, AdminSubjectPlan, AdminSubjectPlanPending } from "@/shared/admin-plans.types";

import "@/styles/admin-plans.css";

interface PlanCardProps {
  /** `workspace` (marca ou unidade) ou `user` (criador). */
  type: AdminPlanAudience;
  /** workspace: id público (uuid). user: id numérico. */
  id: string;
  /** Nome de quem tem o plano, para o título do diálogo. */
  name: string;
  /** Sem permissão de editar, o bloco só mostra o plano. */
  canEdit?: boolean;
  /** Mostra o que a assinatura tem além do nome do plano (ciclo, cobrança, período). Só a ficha da pessoa pede. */
  detailed?: boolean;
}

const WHO: Record<AdminPlanAudience, string> = { workspace: "Marca", user: "Criador" };

/**
 * A linha de apoio do cartão: de onde vem este plano. São três origens, e confundir
 * assinatura paga com plano padrão já fez o Admin dizer que ninguém concedeu nada a
 * quem está pagando.
 */
function sourceText(data: AdminSubjectPlan | undefined): string {
  if (data?.source === "manual") {
    return data.ends_at ? `Concedido pelo Admin, até ${formatDateTime(data.ends_at)}.` : "Concedido pelo Admin, sem data de término.";
  }
  if (data?.source === "site") return "Assinatura paga no site; o plano é alterado por lá.";
  return "Plano padrão: ninguém concedeu outro.";
}

/* Tipados pelo contrato, e não por uma união escrita à mão: se a API ganhar um ciclo ou um estado de cobrança,
   o TypeScript cobra o rótulo novo aqui em vez de a tela mostrar o código cru. */
const PLAN_CYCLE_LABEL: Record<NonNullable<AdminSubjectPlan["cycle"]>, string> = { monthly: "Mensal", yearly: "Anual" };
const PLAN_BILLING_LABEL: Record<NonNullable<AdminSubjectPlan["billing_status"]>, string> = {
  active: "Em dia",
  past_due: "Em atraso",
  canceled: "Cancelada",
  ended: "Encerrada",
};

/**
 * O que a assinatura tem além do nome do plano. Cada linha só aparece com valor: estes campos são opcionais no
 * contrato, e ausente quer dizer "a API não sabe", nunca "não tem" — então nada de "—" no lugar deles. Numa
 * concessão do Admin e no plano padrão eles vêm nulos de propósito (cortesia não tem período pago), e aí o
 * detalhe some em vez de fingir uma cobrança que não existe.
 */
function planDetail(data: AdminSubjectPlan | undefined): AdminKeyValueItem[] {
  if (!data) return [];
  const items: AdminKeyValueItem[] = [];
  if (data.cycle) items.push({ label: "Ciclo", value: PLAN_CYCLE_LABEL[data.cycle] });
  if (data.billing_status) items.push({ label: "Cobrança", value: PLAN_BILLING_LABEL[data.billing_status] });
  if (data.current_period_end) items.push({ label: "Período atual até", value: formatDate(data.current_period_end) });
  // `ends_at` não vira linha: a linha de origem logo acima já diz "Concedido pelo Admin, até tal dia".
  return items;
}

/**
 * A troca marcada que ainda não valeu. A API manda `change` ou `cancel` e NÃO diz se é subida
 * ou descida de plano — por isso a tela não escreve "downgrade": escreveria errado na primeira
 * vez que alguém subisse de plano.
 */
function pendingText(
  pending: AdminSubjectPlanPending | null | undefined,
  planName: string | null,
  planCode: string | null,
): string | null {
  if (!pending) return null;
  const quando = pending.effective_at ? ` em ${formatDate(pending.effective_at)}` : "";
  if (pending.action === "cancel") return `Cancelamento marcado${quando}.`;
  if (planName) return `Troca marcada para ${planName}${quando}.`;
  // Plano desativado depois de marcada a troca: o nome sumiu da lista. Mostra o código
  // ROTULADO como código, como a tela de planos faz, em vez de passá-lo por nome.
  if (planCode) return `Troca marcada para o plano de código ${planCode}${quando}.`;
  return `Troca marcada${quando}.`;
}

/** Fim da concessão: o fim do dia escolhido, no fuso do navegador. */
const endOfDayIso = (day: string) => new Date(`${day}T23:59:59`).toISOString();

/**
 * O plano de uma marca ou de um criador (Free, Basic ou Pro), com a troca feita pelo Admin: escolhe o plano, uma data de
 * término opcional e o motivo (a API exige e guarda na auditoria). "Voltar ao Free" encerra a concessão.
 */
export function PlanCard({ type, id, name, canEdit = true, detailed = false }: PlanCardProps) {
  const query = useAdminSubjectPlan(type, id);
  const [open, setOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const data = query.data;
  const manual = data?.source === "manual";
  /**
   * Quem assina pelo site não recebe concessão por aqui. A API, em `grant`, encerra a assinatura
   * ATIVA do alvo antes de inserir a cortesia — e a assinatura paga é uma linha da mesma tabela,
   * com `source = 'site'`. O registro do pagamento se perderia, sem nada ser cancelado no site,
   * e sem desfazer pela tela. O plano de quem paga se altera no site.
   */
  const pago = data?.source === "site";
  const podeConceder = canEdit && data !== undefined && !pago;
  const podeVoltar = canEdit && manual;
  /**
   * O selo destaca o plano que alguém mudou — concessão do Admin ou assinatura paga.
   * Só o padrão sai apagado. Antes o destaque era só da concessão, então quem pagava
   * aparecia apagado, como se estivesse no plano padrão.
   */
  const changed = data !== undefined && data.source !== "default";
  /**
   * O plano futuro chega como código (`basic`), e quem tem o nome é a lista de planos. Ela só é
   * buscada quando há troca marcada — a mesma economia que a API fez do lado dela.
   */
  const pendingCode = data?.pending?.plan ?? null;
  const planList = useAdminPlans(type, pendingCode !== null);
  const pendingName = planList.data?.find((p) => p.code === pendingCode)?.name ?? null;
  /**
   * Enquanto a lista não chega, a linha espera. Escrevê-la sem o nome e trocar o texto no
   * quadro seguinte mexeria o cartão à toa — e o código nunca entra no lugar do nome.
   */
  const pendingLine =
    pendingCode !== null && planList.isLoading ? null : pendingText(data?.pending, pendingName, pendingCode);
  // Só a ficha da pessoa pede o detalhe; a aba do workspace segue com o cartão curto que já tinha.
  const detail = detailed && !query.isLoading ? planDetail(data) : [];

  /* No cartão detalhado o selo do plano sobe para junto da palavra "Plano", no título: é a identidade do cartão, e repetida
     logo abaixo do título ela só ocupava uma linha. O cartão curto do workspace segue com o selo no corpo. */
  const badge = (
    <AdminBadge tone={changed ? "ok" : "muted"}>{query.isLoading ? "Carregando…" : (data?.plan?.name ?? "Sem plano")}</AdminBadge>
  );
  /* O título é o nome acessível do cartão (`AdminSection` aponta o `aria-labelledby` para ele). Enquanto a
     consulta não volta o selo fica fora dele: o cartão se chamaria "Plano Carregando…" para quem usa leitor. */
  const title = detailed && !query.isLoading ? <span className="adm-plan-title">Plano {badge}</span> : "Plano";

  return (
    <AdminSection title={title}>
      {query.isError ? (
        <p role="alert">Não foi possível carregar o plano.</p>
      ) : (
        <div className="adm-plan">
          <span>
            {/* o selo mora no título, exceto no cartão curto e enquanto a consulta não volta */}
            {!detailed || query.isLoading ? badge : null}
            <small>
              {query.isLoading ? "" : sourceText(data)}
            </small>
            {/* No cartão curto a troca marcada segue sob o selo; no detalhado ela ganha faixa própria, abaixo. */}
            {!detailed && pendingLine ? <small>{pendingLine}</small> : null}
          </span>
          {podeConceder || podeVoltar ? (
            <span className="adm-plan-actions">
              {podeConceder ? (
                <button type="button" className="btn adm-btn-sm" onClick={() => setOpen(true)}>
                  Alterar plano
                </button>
              ) : null}
              {podeVoltar ? (
                <button type="button" className="btn out adm-btn-sm" onClick={() => setRevoking(true)}>
                  Voltar ao padrão
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
      )}
      {/* Três camadas, nesta ordem: que plano é e o que dá para fazer; o que já está marcado para mudar; os fatos
          da assinatura. Antes tudo isso era uma pilha de <small> dentro da coluna do selo. */}
      {detailed && pendingLine ? <p className="adm-plan-pending">{pendingLine}</p> : null}
      {detail.length > 0 ? (
        <div className="adm-plan-facts">
          <AdminKeyValueList items={detail} />
        </div>
      ) : null}
      {open ? <ChangeDialog type={type} id={id} name={name} currentCode={data?.plan?.code} onClose={() => setOpen(false)} /> : null}
      {revoking ? <RevokeDialog type={type} id={id} name={name} onClose={() => setRevoking(false)} /> : null}
    </AdminSection>
  );
}

const dayBR = (day: string) => day.split("-").reverse().join("/");
const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function ChangeDialog({ type, id, name, currentCode, onClose }: { type: AdminPlanAudience; id: string; name: string; currentCode?: string; onClose: () => void }) {
  const plans = useAdminPlans(type);
  const features = useAdminPlanFeatures(type);
  const grant = useGrantPlan(type, id);
  const [code, setCode] = useState<string | null>(null);
  const [withEnd, setWithEnd] = useState(false);
  const [until, setUntil] = useState("");
  const [error, setError] = useState<string | null>(null);
  const dateId = useId();
  const selected = code ?? currentCode ?? null;
  const selectedName = plans.data?.find((p) => p.code === selected)?.name;
  const dateInvalid = withEnd && (until === "" || until < tomorrow());
  const unchanged = selected === currentCode && !withEnd;
  const featureName = (key: string) => features.data?.find((f) => f.key === key)?.name ?? key;

  const confirm = async ({ reason }: AdminConfirmValues) => {
    if (!selected) return;
    setError(null);
    try {
      await grant.mutateAsync({ plan_code: selected, reason, ...(withEnd ? { ends_at: endOfDayIso(until) } : {}) });
      adminToast.success("Plano alterado.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível alterar o plano."));
    }
  };

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={`${WHO[type]} · ${name}`}
      title="Alterar plano"
      confirmLabel={selectedName && selected !== currentCode ? `Mudar para ${selectedName}` : "Alterar plano"}
      pendingLabel="Alterando…"
      pending={grant.isPending}
      error={error}
      confirmDisabled={!selected || dateInvalid || unchanged || plans.isLoading}
      dirty={code !== null || withEnd}
      onConfirm={confirm}
      onClose={onClose}
    >
      <div className="adm-plan-list" role="radiogroup" aria-label="Plano">
        {(plans.data ?? []).map((plan) => {
          const included = plan.rules.filter((r) => r.enabled).map((r) => featureName(r.feature_key));
          const on = selected === plan.code;
          return (
            <button key={plan.code} type="button" role="radio" aria-checked={on} className="adm-plan-row" data-on={on ? "true" : undefined} disabled={grant.isPending} onClick={() => setCode(plan.code)}>
              <i aria-hidden="true" />
              <span>
                <b>
                  {plan.name}
                  {plan.code === currentCode ? <em>Atual</em> : null}
                </b>
                <small>{included.length > 0 ? included.join(" · ") : plan.is_default ? "Plano padrão" : "Sem funcionalidades configuradas"}</small>
              </span>
            </button>
          );
        })}
      </div>
      {withEnd ? (
        <div className="adm-field">
          <label htmlFor={dateId}>Termina em</label>
          <input id={dateId} type="date" className="adm-input" min={tomorrow()} value={until} onChange={(e) => setUntil(e.target.value)} disabled={grant.isPending} aria-invalid={dateInvalid && until !== "" ? true : undefined} />
          <div className="adm-field-foot">
            <span data-error={dateInvalid && until !== "" ? "true" : undefined}>{dateInvalid && until !== "" ? "A data precisa ser de amanhã em diante." : until ? `Depois de ${dayBR(until)} volta ao plano padrão.` : ""}</span>
            <button type="button" className="adm-textbtn" onClick={() => (setWithEnd(false), setUntil(""))}>
              Sem data de término
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="adm-textbtn adm-plan-end" onClick={() => setWithEnd(true)} disabled={grant.isPending}>
          Definir data de término
        </button>
      )}
    </AdminConfirmDialog>
  );
}

function RevokeDialog({ type, id, name, onClose }: { type: AdminPlanAudience; id: string; name: string; onClose: () => void }) {
  const revoke = useRevokePlan(type, id);
  const [error, setError] = useState<string | null>(null);

  const confirm = async ({ reason }: AdminConfirmValues) => {
    setError(null);
    try {
      await revoke.mutateAsync({ reason });
      adminToast.success("Voltou ao plano padrão.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível encerrar a concessão."));
    }
  };

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={`${WHO[type]} · ${name}`}
      title="Voltar ao plano padrão"
      description="Encerra a concessão do Admin: a conta volta ao plano padrão (Free)."
      confirmLabel="Voltar ao padrão"
      pendingLabel="Encerrando…"
      pending={revoke.isPending}
      error={error}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}
