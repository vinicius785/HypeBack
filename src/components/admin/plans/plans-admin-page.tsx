import { useState, type FormEvent } from "react";

import {
  AdminBadge,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminPage,
  AdminPageHeader,
  AdminPager,
  AdminSection,
  AdminSegmentedControl,
  AdminTabPanel,
  AdminTabs,
  adminErrorMessage,
  adminToast,
} from "@/components/admin/platform";
import {
  useAdminPlanFeatures,
  useAdminPlansAll,
  useAdminPlansAudit,
  useCreateFeature,
  useCreatePlan,
  useDeletePlanRule,
  useSetPlanRule,
  useUpdateFeature,
  useUpdatePlan,
} from "@/hooks/admin/use-admin-plans";
import { formatDateTime } from "@/lib/admin/format";
import type { AdminPlan, AdminPlanAudience, AdminPlanFeature } from "@/shared/admin-plans.types";

import "@/styles/admin-plans.css";

type TabId = "matrix" | "features" | "audit";
const TABS = [
  { id: "matrix", label: "Regras por plano" },
  { id: "features", label: "Funcionalidades" },
  { id: "audit", label: "Auditoria" },
] as const;

const AUDIENCE_OPTIONS = [
  { value: "workspace", label: "Marcas" },
  { value: "user", label: "Criadores" },
];

type Rule = AdminPlan["rules"][number];

/** O que a regra diz, em texto: sem regra = liberado (o motor só barra o que o Admin configurou). */
export function ruleText(rule: Rule | undefined): { text: string; tone: "ok" | "muted" | "warn" } {
  if (!rule) return { text: "Liberado", tone: "muted" };
  if (!rule.enabled || rule.limit_value === 0) return { text: "Bloqueado", tone: "warn" };
  if (rule.limit_value == null) return { text: "Liberado", tone: "ok" };
  return { text: `Até ${rule.limit_value}`, tone: "ok" };
}

const ACTION_LABEL: Record<string, string> = {
  "plan.create": "Plano criado",
  "plan.update": "Plano editado",
  "feature.create": "Funcionalidade criada",
  "feature.update": "Funcionalidade editada",
  "rule.set": "Regra definida",
  "rule.delete": "Regra removida",
  "subscription.grant": "Plano concedido",
  "subscription.revoke": "Concessão encerrada",
};

/** Campo de motivo e texto de erro comuns aos formulários desta tela. */
function useFormState() {
  const [error, setError] = useState<string | undefined>();
  return { error, setError };
}

function RuleDialog({ plan, feature, rule, onClose }: { plan: AdminPlan; feature: AdminPlanFeature; rule?: Rule; onClose: () => void }) {
  const set = useSetPlanRule();
  const { error, setError } = useFormState();
  const [enabled, setEnabled] = useState(rule?.enabled ?? true);
  const [limit, setLimit] = useState(rule?.limit_value != null ? String(rule.limit_value) : "");
  const limitNumber = limit.trim() === "" ? null : Number(limit);
  const invalid = limitNumber !== null && (!Number.isInteger(limitNumber) || limitNumber < 0);

  const confirm = async ({ reason }: { reason: string }) => {
    setError(undefined);
    try {
      await set.mutateAsync({ planId: plan.id, featureId: feature.id, enabled, limit_value: enabled ? limitNumber : null, reason });
      adminToast.success("Regra salva.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível salvar a regra."));
    }
  };

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={`${plan.name} · ${feature.name}`}
      title="Regra da funcionalidade"
      description={feature.description ?? undefined}
      confirmLabel="Salvar regra"
      pending={set.isPending}
      pendingLabel="Salvando…"
      error={error}
      confirmDisabled={invalid}
      dirty={enabled !== (rule?.enabled ?? true) || limit !== (rule?.limit_value != null ? String(rule.limit_value) : "")}
      onConfirm={(values) => void confirm(values)}
      onClose={onClose}
    >
      <div className="adm-plan-form">
        <label className="adm-plan-check">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          <span>Este plano inclui a funcionalidade</span>
        </label>
        {enabled ? (
          <label className="adm-plan-field">
            <span>Limite (opcional)</span>
            <input className="adm-input" inputMode="numeric" value={limit} onChange={(event) => setLimit(event.target.value.replace(/\D/g, ""))} placeholder="Sem limite" />
            <small>Vazio = ilimitado. Para o Boost de candidatura é o número por mês; 0 = o plano não inclui.</small>
          </label>
        ) : null}
      </div>
    </AdminConfirmDialog>
  );
}

function DeleteRuleDialog({ plan, feature, onClose }: { plan: AdminPlan; feature: AdminPlanFeature; onClose: () => void }) {
  const remove = useDeletePlanRule();
  const { error, setError } = useFormState();
  const confirm = async ({ reason }: { reason: string }) => {
    setError(undefined);
    try {
      await remove.mutateAsync({ planId: plan.id, featureId: feature.id, reason });
      adminToast.success("Regra removida.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível remover a regra."));
    }
  };
  return (
    <AdminConfirmDialog
      open
      tone="danger"
      eyebrow={`${plan.name} · ${feature.name}`}
      title="Remover a regra?"
      description="Sem regra, a funcionalidade volta a ficar liberada neste plano."
      confirmLabel="Remover regra"
      pending={remove.isPending}
      pendingLabel="Removendo…"
      error={error}
      onConfirm={(values) => void confirm(values)}
      onClose={onClose}
    />
  );
}

function slug(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function PlanDialog({ audience, plan, onClose }: { audience: AdminPlanAudience; plan?: AdminPlan; onClose: () => void }) {
  const create = useCreatePlan();
  const update = useUpdatePlan(plan?.id ?? 0);
  const { error, setError } = useFormState();
  const [name, setName] = useState(plan?.name ?? "");
  const [code, setCode] = useState(plan?.code ?? "");
  const [active, setActive] = useState(plan?.active ?? true);
  const pending = create.isPending || update.isPending;
  const valid = name.trim().length > 1 && (plan ? true : /^[a-z0-9_]+$/.test(code));

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setError(undefined);
    try {
      if (plan) await update.mutateAsync({ name: name.trim(), active: plan.is_default ? undefined : active });
      else await create.mutateAsync({ audience, code, name: name.trim() });
      adminToast.success(plan ? "Plano salvo." : "Plano criado.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível salvar o plano."));
    }
  };

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={audience === "workspace" ? "Planos de marcas" : "Planos de criadores"}
      title={plan ? `Editar ${plan.name}` : "Novo plano"}
      reason={false}
      confirmLabel={plan ? "Salvar" : "Criar plano"}
      pending={pending}
      pendingLabel="Salvando…"
      error={error}
      confirmDisabled={!valid}
      dirty={name !== (plan?.name ?? "") || code !== (plan?.code ?? "")}
      onConfirm={() => void submit()}
      onClose={onClose}
    >
      <div className="adm-plan-form">
        <label className="adm-plan-field">
          <span>Nome</span>
          <input
            className="adm-input"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!plan) setCode(slug(event.target.value));
            }}
            placeholder="Ex.: Pro"
          />
        </label>
        {plan ? null : (
          <label className="adm-plan-field">
            <span>Código</span>
            <input className="adm-input" value={code} onChange={(event) => setCode(slug(event.target.value))} placeholder="pro" />
            <small>Identifica o plano na API e não muda depois.</small>
          </label>
        )}
        {plan && !plan.is_default ? (
          <label className="adm-plan-check">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>Plano ativo</span>
          </label>
        ) : null}
      </div>
    </AdminConfirmDialog>
  );
}

function FeatureDialog({ audience, feature, onClose }: { audience: AdminPlanAudience; feature?: AdminPlanFeature; onClose: () => void }) {
  const create = useCreateFeature();
  const update = useUpdateFeature(feature?.id ?? 0);
  const { error, setError } = useFormState();
  const [name, setName] = useState(feature?.name ?? "");
  const [key, setKey] = useState(feature?.key ?? "");
  const [description, setDescription] = useState(feature?.description ?? "");
  const valid = name.trim().length > 1 && (feature ? true : /^[a-z0-9_]+$/.test(key));

  const submit = async () => {
    setError(undefined);
    try {
      if (feature) await update.mutateAsync({ name: name.trim(), description: description.trim() });
      else await create.mutateAsync({ key, name: name.trim(), description: description.trim() || undefined, audience });
      adminToast.success(feature ? "Funcionalidade salva." : "Funcionalidade criada.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível salvar a funcionalidade."));
    }
  };

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={audience === "workspace" ? "Funcionalidade de marcas" : "Funcionalidade de criadores"}
      title={feature ? `Editar ${feature.name}` : "Nova funcionalidade"}
      reason={false}
      confirmLabel={feature ? "Salvar" : "Criar funcionalidade"}
      pending={create.isPending || update.isPending}
      pendingLabel="Salvando…"
      error={error}
      confirmDisabled={!valid}
      dirty
      onConfirm={() => void submit()}
      onClose={onClose}
    >
      <div className="adm-plan-form">
        <label className="adm-plan-field">
          <span>Nome</span>
          <input
            className="adm-input"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!feature) setKey(slug(event.target.value));
            }}
            placeholder="Ex.: Franquias"
          />
        </label>
        {feature ? null : (
          <label className="adm-plan-field">
            <span>Chave</span>
            <input className="adm-input" value={key} onChange={(event) => setKey(slug(event.target.value))} placeholder="franquias" />
            <small>É a chave usada no código da API; só letras minúsculas, números e _. Não muda depois.</small>
          </label>
        )}
        <label className="adm-plan-field">
          <span>Descrição (opcional)</span>
          <input className="adm-input" value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
      </div>
    </AdminConfirmDialog>
  );
}

type RuleTarget = { plan: AdminPlan; feature: AdminPlanFeature; remove?: boolean };

function MatrixTab({ audience }: { audience: AdminPlanAudience }) {
  const plans = useAdminPlansAll(audience);
  const features = useAdminPlanFeatures(audience);
  const [target, setTarget] = useState<RuleTarget | null>(null);
  const [planForm, setPlanForm] = useState<{ plan?: AdminPlan } | null>(null);

  if (plans.isLoading || features.isLoading) return <AdminListSkeleton rows={4} ariaLabel="Carregando os planos…" />;
  if (plans.isError || features.isError) return <AdminErrorState error={plans.error ?? features.error} onRetry={() => void (plans.refetch(), features.refetch())} />;

  const planRows = plans.data ?? [];
  const featureRows = features.data ?? [];

  return (
    <AdminSection
      title="Plano × funcionalidade"
      description="Sem regra, a funcionalidade fica liberada. Só é barrado o que você configurar aqui."
      actions={
        <button type="button" className="btn out adm-btn-sm" onClick={() => setPlanForm({})}>
          Novo plano
        </button>
      }
    >
      {featureRows.length === 0 ? (
        <AdminEmptyState title="Nenhuma funcionalidade cadastrada" description="Crie uma na aba Funcionalidades para definir regras por plano." />
      ) : (
        <div className="adm-matrix-wrap">
          <table className="adm-matrix">
            <thead>
              <tr>
                <th scope="col">Funcionalidade</th>
                {planRows.map((plan) => (
                  <th scope="col" key={plan.id}>
                    <button type="button" className="adm-textbtn" onClick={() => setPlanForm({ plan })} title="Editar plano">
                      {plan.name}
                    </button>
                    {plan.is_default ? <small>padrão</small> : null}
                    {!plan.active ? <small>desativado</small> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {featureRows.map((feature) => (
                <tr key={feature.id}>
                  <th scope="row">
                    {feature.name}
                    <small>{feature.key}</small>
                  </th>
                  {planRows.map((plan) => {
                    const rule = plan.rules.find((r) => r.feature_id === feature.id);
                    const shown = ruleText(rule);
                    return (
                      <td key={plan.id}>
                        <button type="button" className="adm-matrix-cell" data-tone={shown.tone} onClick={() => setTarget({ plan, feature })} aria-label={`${feature.name} no plano ${plan.name}: ${shown.text}. Editar regra`}>
                          {shown.text}
                        </button>
                        {rule ? (
                          <button type="button" className="adm-matrix-x" onClick={() => setTarget({ plan, feature, remove: true })} aria-label={`Remover a regra de ${feature.name} no plano ${plan.name}`}>
                            ×
                          </button>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {target && !target.remove ? (
        <RuleDialog plan={target.plan} feature={target.feature} rule={target.plan.rules.find((r) => r.feature_id === target.feature.id)} onClose={() => setTarget(null)} />
      ) : null}
      {target?.remove ? <DeleteRuleDialog plan={target.plan} feature={target.feature} onClose={() => setTarget(null)} /> : null}
      {planForm ? <PlanDialog audience={audience} plan={planForm.plan} onClose={() => setPlanForm(null)} /> : null}
    </AdminSection>
  );
}

function FeaturesTab({ audience }: { audience: AdminPlanAudience }) {
  const features = useAdminPlanFeatures(audience);
  const [form, setForm] = useState<{ feature?: AdminPlanFeature } | null>(null);
  if (features.isLoading) return <AdminListSkeleton rows={4} ariaLabel="Carregando as funcionalidades…" />;
  if (features.isError) return <AdminErrorState error={features.error} onRetry={() => void features.refetch()} />;
  const rows = features.data ?? [];
  return (
    <AdminSection
      title="Funcionalidades"
      description="O que um plano pode liberar ou limitar. A chave é a usada no código da API."
      actions={
        <button type="button" className="btn adm-btn-sm" onClick={() => setForm({})}>
          Nova funcionalidade
        </button>
      }
    >
      {rows.length === 0 ? (
        <AdminEmptyState title="Nenhuma funcionalidade ainda" description="Use “Nova funcionalidade” para cadastrar a primeira." />
      ) : (
        <ul className="adm-plan-list">
          {rows.map((feature) => (
            <li key={feature.id} className="adm-plan-row">
              <span>
                <b>{feature.name}</b>
                <small>
                  {feature.key}
                  {feature.description ? ` · ${feature.description}` : ""}
                </small>
              </span>
              <button type="button" className="adm-textbtn" onClick={() => setForm({ feature })}>
                Editar
              </button>
            </li>
          ))}
        </ul>
      )}
      {form ? <FeatureDialog audience={audience} feature={form.feature} onClose={() => setForm(null)} /> : null}
    </AdminSection>
  );
}

function summary(entry: { before: unknown; after: unknown }): string {
  const after = entry.after && typeof entry.after === "object" ? (entry.after as Record<string, unknown>) : null;
  if (!after) return "";
  const parts = ["feature", "name", "code", "key", "plan_id"].filter((k) => after[k] != null).map((k) => `${k}: ${String(after[k])}`);
  if (typeof after.enabled === "boolean") parts.push(after.enabled ? "liberado" : "bloqueado");
  if (after.limit_value != null) parts.push(`limite ${String(after.limit_value)}`);
  return parts.join(" · ");
}

function AuditTab() {
  const [page, setPage] = useState(1);
  const audit = useAdminPlansAudit(page);
  if (audit.isLoading) return <AdminListSkeleton rows={6} ariaLabel="Carregando a auditoria…" />;
  if (audit.isError) return <AdminErrorState error={audit.error} onRetry={() => void audit.refetch()} />;
  const rows = audit.data?.data ?? [];
  const meta = audit.data?.meta;
  return (
    <AdminSection title="Auditoria dos planos" description="Toda mudança de plano, regra e concessão, com quem fez e o motivo.">
      {rows.length === 0 ? (
        <AdminEmptyState title="Nada registrado ainda" description="As mudanças feitas nesta tela aparecem aqui." />
      ) : (
        <ul className="adm-plan-list">
          {rows.map((entry) => (
            <li key={entry.id} className="adm-plan-row">
              <span>
                <b>{ACTION_LABEL[entry.action] ?? entry.action}</b>
                <small>
                  {formatDateTime(entry.created_at)}
                  {entry.actor_user_id != null ? ` · usuário ${entry.actor_user_id}` : ""}
                  {entry.subject_type ? ` · ${entry.subject_type} ${entry.subject_id ?? ""}` : ""}
                </small>
                {summary(entry) ? <small>{summary(entry)}</small> : null}
                {entry.reason ? <small>Motivo: {entry.reason}</small> : null}
              </span>
              <AdminBadge tone="muted">{entry.action.split(".")[0]}</AdminBadge>
            </li>
          ))}
        </ul>
      )}
      {meta ? <AdminPager page={meta.page} perPage={meta.per_page} total={meta.total} onPageChange={setPage} disabled={audit.isFetching} /> : null}
    </AdminSection>
  );
}

/** Planos (`/admin/plans`): o que cada plano libera ou limita, as funcionalidades e a trilha de mudanças. */
export function AdminPlansPage() {
  const [tab, setTab] = useState<TabId>("matrix");
  const [audience, setAudience] = useState<AdminPlanAudience>("workspace");
  return (
    <AdminPage>
      <AdminPageHeader
        title="Planos"
        subtitle="Defina o que Free, Basic e Pro liberam para marcas e criadores. Não há cobrança: o plano é concedido manualmente."
        actions={<AdminSegmentedControl options={AUDIENCE_OPTIONS} value={audience} onChange={(value) => setAudience(value as AdminPlanAudience)} ariaLabel="Público dos planos" />}
      />
      <AdminTabs tabs={TABS} value={tab} onChange={setTab} ariaLabel="Seções dos planos" idPrefix="adm-plans" />
      <AdminTabPanel idPrefix="adm-plans" id="matrix" active={tab === "matrix"}>
        <MatrixTab key={audience} audience={audience} />
      </AdminTabPanel>
      <AdminTabPanel idPrefix="adm-plans" id="features" active={tab === "features"}>
        <FeaturesTab key={audience} audience={audience} />
      </AdminTabPanel>
      <AdminTabPanel idPrefix="adm-plans" id="audit" active={tab === "audit"}>
        <AuditTab />
      </AdminTabPanel>
    </AdminPage>
  );
}
