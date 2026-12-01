import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { useQueryClient } from "@tanstack/react-query";

import {
  AdminBadge,
  AdminConfirmDialog,
  AdminDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminPage,
  AdminPageHeader,
  AdminPager,
  AdminSection,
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
  PLANS_CATALOG_KEY,
  useAdminFeatureCatalog,
  removePlanIcon,
  uploadPlanIcon,
  useUpdateFeature,
  useUpdatePlan,
} from "@/hooks/admin/use-admin-plans";
import { formatDateTime } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import type { AdminPlan, AdminPlanAudience, AdminPlanFeature } from "@/shared/admin-plans.types";

import { limitLabel, isMultiplier, multiplierText, multiplierToHundredths } from "./multiplier";
import { brlToCents, centsToBRL, priceLabel, type BillingPeriod } from "./plan-price";
import { FeaturePicker } from "./feature-picker";
import { AdminPlansIsland, type PlansTab } from "./plans-island";

import "@/styles/admin-plans.css";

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

const CODE_RULE = /^[a-z][a-z0-9_]{1,39}$/;
const ICON_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ICON_MAX = 5 * 1024 * 1024;

function PlanBadge({ plan }: { plan: AdminPlan }) {
  const src = plan.icon_url ? (plan.icon_url.startsWith("/") ? getUploadUrl(plan.icon_url) : plan.icon_url) : undefined;
  return <span className="adm-plan-badge" aria-hidden="true">{src ? <img src={src} alt="" /> : plan.name.trim()[0]?.toUpperCase()}</span>;
}

function PlanDialog({ audience, plan, onClose }: { audience: AdminPlanAudience; plan?: AdminPlan; onClose: () => void }) {
  const queryClient = useQueryClient();
  const create = useCreatePlan();
  const update = useUpdatePlan(plan?.id ?? 0);
  const { error, setError } = useFormState();
  const [name, setName] = useState(plan?.name ?? "");
  const [code, setCode] = useState(plan?.code ?? "");
  const [active, setActive] = useState(plan?.active ?? true);
  const [price, setPrice] = useState(centsToBRL(plan?.price_cents));
  const [period, setPeriod] = useState<BillingPeriod>(plan?.billing_period ?? "monthly");
  const [file, setFile] = useState<File | null>(null);
  const [removeIcon, setRemoveIcon] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  const cents = brlToCents(price);
  const savedIcon = plan?.icon_url ? (plan.icon_url.startsWith("/") ? getUploadUrl(plan.icon_url) : plan.icon_url) : undefined;
  const iconSrc = preview ?? (removeIcon ? undefined : savedIcon);
  const pending = busy || create.isPending || update.isPending;
  const valid = name.trim().length > 1 && CODE_RULE.test(code) && cents !== undefined;
  const dirty =
    name !== (plan?.name ?? "") || code !== (plan?.code ?? "") || active !== (plan?.active ?? true) || price !== centsToBRL(plan?.price_cents) || period !== (plan?.billing_period ?? "monthly") || !!file || removeIcon;

  const pickFile = (picked: File | undefined) => {
    if (!picked) return;
    if (!ICON_TYPES.includes(picked.type)) return setError("Use uma imagem JPEG, PNG ou WebP.");
    if (picked.size > ICON_MAX) return setError("A imagem passa de 5 MB.");
    setError(undefined);
    setRemoveIcon(false);
    setFile(picked);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid || pending) return;
    setError(undefined);
    setBusy(true);
    try {
      const billing = cents == null ? { price_cents: null, billing_period: null } : { price_cents: cents, billing_period: period };
      let planId = plan?.id;
      if (plan) {
        await update.mutateAsync({ name: name.trim(), ...(code !== plan.code ? { code } : {}), active: plan.is_default ? undefined : active, ...billing });
      } else {
        const created = await create.mutateAsync({ audience, code, name: name.trim(), ...billing });
        planId = created.id;
      }
      if (planId != null) {
        try {
          if (file) await uploadPlanIcon(planId, file);
          else if (removeIcon && plan?.icon_url) await removePlanIcon(planId);
        } catch (failure) {
          await queryClient.invalidateQueries({ queryKey: PLANS_CATALOG_KEY[0] });
          setError(`${plan ? "Plano salvo" : "Plano criado"}, mas o ícone não foi enviado: ${adminErrorMessage(failure, "tente de novo.")}`);
          setFile(null);
          setBusy(false);
          return;
        }
        await queryClient.invalidateQueries({ queryKey: PLANS_CATALOG_KEY[0] });
      }
      adminToast.success(plan ? "Plano salvo." : "Plano criado.");
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível salvar o plano."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminDialog
      open
      size="lg"
      onClose={onClose}
      busy={pending}
      dirty={dirty}
      title={plan ? `Editar ${plan.name}` : "Novo plano"}
      description={audience === "workspace" ? "Plano de marcas" : "Plano de criadores"}
      footer={
        <>
          <button type="button" className="btn out" onClick={onClose} disabled={pending}>
            Cancelar
          </button>
          <button type="submit" form="adm-plan-form" className="btn" disabled={!valid || pending}>
            {pending ? "Salvando…" : plan ? "Salvar plano" : "Criar plano"}
          </button>
        </>
      }
    >
      <form id="adm-plan-form" className="adm-pf" onSubmit={(event) => void submit(event)}>
        <div className="adm-pf-hero" aria-hidden="true">
          <span className="adm-pf-badge">{iconSrc ? <img src={iconSrc} alt="" /> : (name.trim()[0] ?? "?").toUpperCase()}</span>
          <span className="adm-pf-hero-t">
            <b>{name.trim() || "Nome do plano"}</b>
            <small>{code || "codigo_interno"}</small>
          </span>
          <span className="adm-pf-hero-price">{cents === undefined ? "—" : priceLabel(cents, period)}</span>
        </div>

        <div className="adm-pf-grid">
          <label className="adm-pf-field">
            <span>Nome</span>
            <input value={name} maxLength={40} autoFocus data-adm-autofocus placeholder="Ex.: Pro" onChange={(event) => (setName(event.target.value), !plan && setCode(slug(event.target.value)))} />
          </label>
          <label className="adm-pf-field">
            <span>Código interno</span>
            <input className="adm-pf-mono" value={code} placeholder="pro" onChange={(event) => setCode(slug(event.target.value))} />
            <small>{plan ? "Mudar o código não afeta quem já tem o plano." : "Usado pela API. Começa com letra; minúsculas, números e _."}</small>
          </label>
          <div className="adm-pf-field">
            <span>Preço</span>
            <span className="adm-pf-money">
              <i>R$</i>
              <input inputMode="decimal" placeholder="0,00" aria-label="Preço do plano" value={price} onChange={(event) => setPrice(event.target.value.replace(/[^\d.,]/g, ""))} />
              <select aria-label="Período da cobrança" value={period} onChange={(event) => setPeriod(event.target.value as BillingPeriod)}>
                <option value="monthly">/ mês</option>
                <option value="yearly">/ ano</option>
              </select>
            </span>
            <small>{cents === undefined ? "Preço inválido." : "Só informativo: não há cobrança."}</small>
          </div>
          <div className="adm-pf-field">
            <span>Ícone, selo ou insígnia</span>
            <input ref={fileInput} type="file" accept={ICON_TYPES.join(",")} hidden onChange={(event) => (pickFile(event.target.files?.[0]), (event.target.value = ""))} />
            <span className="adm-pf-iconrow">
              <button type="button" className="adm-pf-drop" onClick={() => fileInput.current?.click()}>
                {iconSrc ? "Trocar imagem" : "Escolher imagem"}
              </button>
              {iconSrc ? (
                <button
                  type="button"
                  className="adm-textbtn"
                  onClick={() => {
                    setFile(null);
                    setRemoveIcon(true);
                  }}
                >
                  Remover
                </button>
              ) : null}
            </span>
            <small>JPEG, PNG ou WebP, até 5 MB.</small>
          </div>
        </div>

        {plan && !plan.is_default ? (
          <label className="adm-pf-active">
            <span>
              <b>Plano ativo</b>
              <small>Desativado, deixa de aparecer para novas concessões.</small>
            </span>
            <span className="adm-switch">
              <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
              <span aria-hidden="true" />
            </span>
          </label>
        ) : null}

        {error ? (
          <p className="adm-pf-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </AdminDialog>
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
  const catalog = useAdminFeatureCatalog();
  const fromCode = feature ? [] : (catalog.data?.in_code ?? []).filter((entry) => entry.audience === audience && !entry.registered);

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
        {fromCode.length > 0 ? (
          <div className="adm-plan-field">
            <span>Chaves que a API já usa</span>
            <span className="adm-fkeys">
              {fromCode.map((entry) => (
                <button key={entry.key} type="button" className="adm-fkey" aria-pressed={key === entry.key} onClick={() => setKey(entry.key)}>
                  {entry.key}
                </button>
              ))}
            </span>
            <small>Escolha uma para ligar ao plano, ou digite outra chave abaixo.</small>
          </div>
        ) : null}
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

type Cell = { enabled: boolean; limit: string };
type RuleTarget = { plan: AdminPlan; feature: AdminPlanFeature };

const cellKey = (planId: number, featureId: number) => `${planId}:${featureId}`;

/** O que o plano diz hoje: sem regra, a funcionalidade está liberada e sem limite. */
function baseCell(plan: AdminPlan, featureId: number): Cell {
  const rule = plan.rules.find((r) => r.feature_id === featureId);
  return { enabled: rule?.enabled ?? true, limit: rule?.limit_value != null ? String(rule.limit_value) : "" };
}

/** Campo do multiplicador (1x, 1,5x, 2x): o texto é livre enquanto se digita e o valor guardado vai em centésimos. */
function MultiplierInput({ value, disabled, label, onChange }: { value: string; disabled: boolean; label: string; onChange: (hundredths: string) => void }) {
  const [text, setText] = useState(multiplierText(value));
  return (
    <span className="adm-cell-mult">
      <input
        className="adm-cell-limit"
        inputMode="decimal"
        disabled={disabled}
        value={text}
        placeholder="1"
        aria-label={label}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const parsed = multiplierToHundredths(next);
          if (parsed !== null) onChange(parsed);
        }}
      />
      <i aria-hidden="true">x</i>
    </span>
  );
}

function SaveRulesDialog({ changes, onClose, onSaved }: { changes: Array<{ plan: AdminPlan; feature: AdminPlanFeature; cell: Cell }>; onClose: () => void; onSaved: (savedKeys: string[]) => void }) {
  const set = useSetPlanRule();
  const { error, setError } = useFormState();
  const confirm = async ({ reason }: { reason: string }) => {
    setError(undefined);
    const saved: string[] = [];
    try {
      for (const { plan, feature, cell } of changes) {
        await set.mutateAsync({ planId: plan.id, featureId: feature.id, enabled: cell.enabled, limit_value: cell.enabled && cell.limit !== "" ? Number(cell.limit) : null, reason });
        saved.push(cellKey(plan.id, feature.id));
      }
      adminToast.success(changes.length === 1 ? "Regra salva." : `${changes.length} regras salvas.`);
      onSaved(saved);
      onClose();
    } catch (failure) {
      onSaved(saved);
      setError(`${saved.length} de ${changes.length} salvas. ${adminErrorMessage(failure, "Não foi possível salvar as regras.")}`);
    }
  };
  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      title={changes.length === 1 ? "Salvar 1 alteração?" : `Salvar ${changes.length} alterações?`}
      description="Os planos passam a valer assim assim que salvar. O motivo fica na auditoria."
      consequences={changes.map(({ plan, feature, cell }) => `${plan.name} · ${feature.name}: ${!cell.enabled ? "bloqueado" : limitLabel(feature.key, cell.limit)}`)}
      consequencesTitle="O que muda"
      confirmLabel="Salvar"
      pending={set.isPending}
      pendingLabel="Salvando…"
      error={error}
      onConfirm={(values) => void confirm(values)}
      onClose={onClose}
    />
  );
}

/**
 * Planos: um cartão por plano (marca ou criador). Cada cartão lista as funcionalidades que o plano tem regra (incluída ou
 * não, e o limite), com "Adicionar funcionalidade" e remover. As mudanças ficam marcadas até salvar; um motivo vale para todas.
 */
function PlansTab({ audience }: { audience: AdminPlanAudience }) {
  const plans = useAdminPlansAll(audience);
  const features = useAdminPlanFeatures(audience);
  const [draft, setDraft] = useState<Record<string, Cell>>({});
  const [added, setAdded] = useState<Record<string, true>>({});
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<RuleTarget | null>(null);
  const [planForm, setPlanForm] = useState<{ plan?: AdminPlan } | null>(null);

  if (plans.isLoading || features.isLoading) return <AdminListSkeleton rows={4} ariaLabel="Carregando os planos…" />;
  if (plans.isError || features.isError) return <AdminErrorState error={plans.error ?? features.error} onRetry={() => void (plans.refetch(), features.refetch())} />;

  const planRows = plans.data ?? [];
  const featureRows = features.data ?? [];

  const valueOf = (plan: AdminPlan, featureId: number): Cell => draft[cellKey(plan.id, featureId)] ?? baseCell(plan, featureId);
  const edit = (plan: AdminPlan, featureId: number, patch: Partial<Cell>) => {
    const next = { ...valueOf(plan, featureId), ...patch };
    const base = baseCell(plan, featureId);
    const key = cellKey(plan.id, featureId);
    setDraft((current) => {
      const copy = { ...current };
      if (!added[key] && next.enabled === base.enabled && next.limit === base.limit) delete copy[key];
      else copy[key] = next;
      return copy;
    });
  };
  const add = (plan: AdminPlan, featureId: number) => {
    const key = cellKey(plan.id, featureId);
    setAdded((current) => ({ ...current, [key]: true }));
    setDraft((current) => ({ ...current, [key]: { enabled: true, limit: "" } }));
  };
  const dropAdded = (plan: AdminPlan, featureId: number) => {
    const key = cellKey(plan.id, featureId);
    setAdded((current) => {
      const copy = { ...current };
      delete copy[key];
      return copy;
    });
    setDraft((current) => {
      const copy = { ...current };
      delete copy[key];
      return copy;
    });
  };

  const changes = planRows.flatMap((plan) =>
    featureRows.flatMap((feature) => {
      const cell = draft[cellKey(plan.id, feature.id)];
      return cell ? [{ plan, feature, cell }] : [];
    }),
  );

  return (
    <>
      <AdminSection
        title={audience === "workspace" ? "Planos de marcas" : "Planos de criadores"}
        description="O que cada plano inclui e o limite. Sem limite = ilimitado. Funcionalidade sem regra no plano fica liberada."
        actions={
          <button type="button" className="btn out adm-btn-sm" onClick={() => setPlanForm({})}>
            Novo plano
          </button>
        }
      >
        {planRows.length === 0 ? <AdminEmptyState title="Nenhum plano ainda" description="Use “Novo plano” para criar o primeiro." /> : null}
        <div className="adm-plans-grid">
          {planRows.map((plan) => {
            const ruleIds = new Set(plan.rules.map((r) => r.feature_id));
            const rows = featureRows.filter((f) => ruleIds.has(f.id) || added[cellKey(plan.id, f.id)]);
            const available = featureRows.filter((f) => !rows.includes(f));
            return (
              <article key={plan.id} className="adm-plancard" data-inactive={!plan.active || undefined}>
                <header>
                  <span className="adm-plancard-id">
                    <PlanBadge plan={plan} />
                    <span>
                    <b>{plan.name}</b>
                    <small>{priceLabel(plan.price_cents, plan.billing_period)}</small>
                    <small>
                      código {plan.code}
                      {plan.is_default ? " · padrão" : ""}
                      {!plan.active ? " · desativado" : ""}
                    </small>
                    </span>
                  </span>
                  <button type="button" className="adm-textbtn" onClick={() => setPlanForm({ plan })}>
                    Editar
                  </button>
                </header>
                {rows.length === 0 ? (
                  <p className="adm-plancard-empty">Nenhuma regra. Tudo está liberado neste plano.</p>
                ) : (
                  <ul>
                    {rows.map((feature) => {
                      const cell = valueOf(plan, feature.id);
                      const key = cellKey(plan.id, feature.id);
                      return (
                        <li key={feature.id}>
                          <div className="adm-cell" data-changed={!!draft[key] || undefined} data-off={!cell.enabled || undefined}>
                            <label className="adm-switch">
                              <input type="checkbox" checked={cell.enabled} onChange={(event) => edit(plan, feature.id, { enabled: event.target.checked })} aria-label={`${feature.name}: incluída no plano ${plan.name}`} />
                              <span aria-hidden="true" />
                            </label>
                            <span className="adm-cell-name">
                              <b>{feature.name}</b>
                              {feature.description ? <small>{feature.description}</small> : null}
                            </span>
                            {isMultiplier(feature.key) ? (
                              <MultiplierInput value={cell.limit} disabled={!cell.enabled} label={`${feature.name} no plano ${plan.name} (multiplicador)`} onChange={(limit) => edit(plan, feature.id, { limit })} />
                            ) : (
                              <input
                                className="adm-cell-limit"
                                inputMode="numeric"
                                disabled={!cell.enabled}
                                value={cell.limit}
                                placeholder="∞"
                                aria-label={`Limite de ${feature.name} no plano ${plan.name} (vazio = ilimitado)`}
                                onChange={(event) => edit(plan, feature.id, { limit: event.target.value.replace(/\D/g, "") })}
                              />
                            )}
                            <button
                              type="button"
                              className="adm-matrix-x"
                              aria-label={`Remover ${feature.name} do plano ${plan.name}`}
                              title="Remover do plano (volta a ficar liberada)"
                              onClick={() => (added[key] ? dropAdded(plan, feature.id) : setRemoving({ plan, feature }))}
                            >
                              ×
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {available.length > 0 ? (
                  <FeaturePicker features={available} planName={plan.name} onPick={(feature) => add(plan, feature.id)} />
                ) : featureRows.length === 0 ? (
                  <p className="adm-plancard-empty">Cadastre funcionalidades na seção Funcionalidades.</p>
                ) : null}
              </article>
            );
          })}
        </div>
        {changes.length > 0 ? (
          <div className="adm-savebar" role="region" aria-label="Alterações não salvas">
            <span>
              <b>{changes.length}</b> {changes.length === 1 ? "alteração não salva" : "alterações não salvas"}
            </span>
            <span>
              <button
                type="button"
                className="btn out adm-btn-sm"
                onClick={() => {
                  setDraft({});
                  setAdded({});
                }}
              >
                Descartar
              </button>
              <button type="button" className="btn adm-btn-sm" onClick={() => setSaving(true)}>
                Salvar alterações
              </button>
            </span>
          </div>
        ) : null}
      </AdminSection>
      {saving ? (
        <SaveRulesDialog
          changes={changes}
          onClose={() => setSaving(false)}
          onSaved={(keys) => {
            setDraft((current) => {
              const copy = { ...current };
              for (const key of keys) delete copy[key];
              return copy;
            });
            setAdded((current) => {
              const copy = { ...current };
              for (const key of keys) delete copy[key];
              return copy;
            });
          }}
        />
      ) : null}
      {removing ? <DeleteRuleDialog plan={removing.plan} feature={removing.feature} onClose={() => setRemoving(null)} /> : null}
      {planForm ? <PlanDialog audience={audience} plan={planForm.plan} onClose={() => setPlanForm(null)} /> : null}
    </>
  );
}

function FeaturesTab({ audience }: { audience: AdminPlanAudience }) {
  const features = useAdminPlanFeatures(audience);
  const catalog = useAdminFeatureCatalog();
  const enforced = new Map((catalog.data?.in_code ?? []).map((entry) => [entry.key, entry.enforced_by]));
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
              <span className="adm-frow-end">
                {enforced.has(feature.key) ? <AdminBadge tone="ok">Ligada na API</AdminBadge> : <AdminBadge tone="muted">Ainda não muda o acesso</AdminBadge>}
                <button type="button" className="adm-textbtn" onClick={() => setForm({ feature })}>
                  Editar
                </button>
              </span>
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
  const [tab, setTab] = useState<PlansTab>("plans");
  const [audience, setAudience] = useState<AdminPlanAudience>("workspace");
  return (
    <AdminPage>
      <AdminPageHeader
        title="Planos"
        subtitle="Defina o que Free, Basic e Pro liberam para marcas e criadores. Não há cobrança: o plano é concedido manualmente."
      />
      <AdminPlansIsland tab={tab} onTab={setTab} value={audience} onChange={setAudience} />
      {tab === "plans" ? <PlansTab key={audience} audience={audience} /> : null}
      {tab === "features" ? <FeaturesTab key={audience} audience={audience} /> : null}
      {tab === "audit" ? <AuditTab /> : null}
    </AdminPage>
  );
}
