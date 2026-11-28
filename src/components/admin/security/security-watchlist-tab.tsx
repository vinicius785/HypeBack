import { useId, useMemo, useState } from "react";

import {
  adminToast,
  AdminDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminSection,
} from "@/components/admin/platform";
import { useStopWatching, useSecurityWatchlist, useWatchEmail } from "@/hooks/admin/use-admin-security";
import { describeAdminError } from "@/lib/admin/admin-errors";
import type { SecurityWatch } from "@/shared/admin-platform.types";

import {
  DEFAULT_WATCH_DAYS,
  DEFAULT_WATCH_FILTER,
  filterWatchlist,
  REASON_MAX,
  REASON_MIN,
  WATCH_DURATIONS,
  type WatchFilter,
} from "./security-labels";
import { WatchTriage, type WatchItem } from "./security-watch-triage";

import "@/styles/admin-security.css";

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ativos primeiro; dentro de cada grupo, o mais recente no topo. */
export function sortWatchlist(list: readonly SecurityWatch[]): SecurityWatch[] {
  return [...list].sort((a, b) => Number(b.active) - Number(a.active) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Diálogo "Vigiar e-mail": e-mail e motivo (5 a 500). 409 vira o texto fixo; 400 mostra as mensagens da API. */
function WatchDialog({ onClose, initial }: { onClose: () => void; initial?: { email: string; reason: string } }) {
  const reactivating = Boolean(initial);
  const [email, setEmail] = useState(initial?.email ?? "");
  const [reason, setReason] = useState(initial?.reason ?? "");
  // Prazo: 7 dias é o sugerido; "Sem prazo" não envia `days`. Reativar um inativo escolhe de novo.
  const [days, setDays] = useState<number | null>(DEFAULT_WATCH_DAYS);
  const [touched, setTouched] = useState({ email: false, reason: false });
  const [error, setError] = useState<string | null>(null);
  const mutation = useWatchEmail();
  const ids = { email: useId(), reason: useId() };

  const emailError = !EMAIL_SHAPE.test(email.trim()) ? "Informe um e-mail válido." : null;
  const reasonError = reason.trim().length < REASON_MIN ? `Descreva o motivo com pelo menos ${REASON_MIN} caracteres.` : null;
  const valid = !emailError && !reasonError;

  const submit = async () => {
    setTouched({ email: true, reason: true });
    if (!valid || mutation.isPending) return;
    setError(null);
    try {
      const result = await mutation.mutateAsync({ email, reason, ...(days ? { days } : {}) });
      adminToast.success(result.reactivated ? "Vigilância reativada." : "E-mail adicionado aos vigiados.");
      onClose();
    } catch (failure) {
      // 409 WATCH_ALREADY_ACTIVE: a API diz se é o mesmo e-mail ou uma variação (Gmail com pontos ou +algo); a mensagem dela vale
      setError(describeAdminError(failure));
    }
  };

  return (
    <AdminDialog
      open
      title={reactivating ? "Reativar vigilância" : "Vigiar e-mail"}
      description="Quando uma conta com este e-mail abrir sessão, a sentinela cria um alerta. Nada é bloqueado."
      busy={mutation.isPending}
      dirty={!reactivating && (email.trim() !== "" || reason.trim() !== "")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" disabled={mutation.isPending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={mutation.isPending} onClick={() => void submit()}>
            {mutation.isPending ? "Salvando…" : reactivating ? "Reativar" : "Vigiar"}
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label htmlFor={ids.email}>E-mail</label>
        <input
          id={ids.email}
          type="email"
          className="adm-input"
          value={email}
          readOnly={mutation.isPending || reactivating}
          autoComplete="off"
          spellCheck={false}
          placeholder="nome@empresa.com.br"
          aria-invalid={touched.email && emailError ? true : undefined}
          data-adm-autofocus
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, email: true }))}
        />
        <div className="adm-field-foot">
          <span data-error={touched.email && emailError ? "true" : undefined}>{touched.email ? (emailError ?? "") : ""}</span>
        </div>
      </div>
      <div className="adm-field">
        <label htmlFor={ids.reason}>Motivo</label>
        <textarea
          id={ids.reason}
          className="adm-input"
          value={reason}
          maxLength={REASON_MAX}
          readOnly={mutation.isPending}
          placeholder="Por que esta conta precisa ser vigiada?"
          aria-invalid={touched.reason && reasonError ? true : undefined}
          onChange={(event) => setReason(event.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, reason: true }))}
        />
        <div className="adm-field-foot">
          <span data-error={touched.reason && reasonError ? "true" : undefined}>{touched.reason ? (reasonError ?? "") : ""}</span>
          <span className="adm-field-count">
            {reason.length}/{REASON_MAX}
          </span>
        </div>
      </div>
      <fieldset className="adm-field adm-sec-durs" disabled={mutation.isPending}>
        <legend>Por quanto tempo vigiar?</legend>
        <div className="adm-sec-durs-g" role="radiogroup" aria-label="Prazo da vigilância">
          {WATCH_DURATIONS.map((option) => (
            <button
              key={option.label}
              type="button"
              role="radio"
              aria-checked={days === option.days}
              className="adm-sec-dur"
              data-on={days === option.days ? "true" : undefined}
              onClick={() => setDays(option.days)}
            >
              <b>{option.label}</b>
              {option.hint ? <small>{option.hint}</small> : null}
            </button>
          ))}
        </div>
        <small className="adm-sec-durs-note">{days ? "Depois do prazo, a vigilância termina sozinha." : "A vigilância fica ativa até alguém parar."}</small>
      </fieldset>
      {error ? (
        <div className="adm-dialog-error" role="alert">
          {error}
        </div>
      ) : null}
    </AdminDialog>
  );
}

/**
 * Aba "Vigiados": os cartões de quem está sob vigilância (ativos primeiro). O filtro, a busca e o "Vigiar e-mail" ficam na ilha
 * da tela (`SecurityPage`), que passa o estado pronto: aqui só se mostra a lista e se cuida do cadastro e do "Parar de vigiar".
 */
export function SecurityWatchlistTab({
  filter,
  term,
  adding,
  onAddingChange,
  onClearFilters,
  onShowAll,
}: {
  filter: WatchFilter;
  term: string;
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
  onClearFilters: () => void;
  /** Passa o filtro para "Todos" (quando não há nenhum vigiado ativo e só restam os encerrados). */
  onShowAll: () => void;
}) {
  const query = useSecurityWatchlist();
  const stop = useStopWatching();
  const [reactivating, setReactivating] = useState<SecurityWatch | null>(null);

  const all = useMemo(() => (query.data ? sortWatchlist(query.data) : []), [query.data]);
  const list = useMemo(() => filterWatchlist(all, filter, term), [all, filter, term]);
  const items: WatchItem[] = useMemo(
    () =>
      list.map((watch) => ({
        id: watch.id,
        label: watch.email,
        accountName: watch.registered_user ? watch.registered_user.name?.trim() || `Conta #${watch.registered_user.id}` : null,
        accountId: watch.registered_user?.id ?? null,
        accountEmail: watch.registered_user?.email ?? null,
        photo: watch.registered_user?.photo ?? null,
        reason: watch.reason,
        active: watch.active,
        createdAt: watch.created_at,
        deactivatedAt: watch.deactivated_at,
        expiresAt: watch.expires_at,
        lastActivityAt: watch.last_activity_at,
      })),
    [list],
  );

  let body;
  if (query.isLoading) body = <AdminListSkeleton variant="rows" rows={3} ariaLabel="Carregando vigiados…" />;
  else if (query.error) body = <AdminErrorState compact error={query.error} onRetry={() => void query.refetch()} retrying={query.isRefetching} />;
  else if (all.length === 0) {
    body = <AdminEmptyState compact icon="eye" title="Nenhum e-mail vigiado" description="Use “Vigiar e-mail”, na ilha, e a sentinela avisa quando essa conta abrir sessão." />;
  } else if (list.length === 0 && filter === DEFAULT_WATCH_FILTER && !term.trim()) {
    body = (
      <AdminEmptyState
        compact
        icon="eye"
        title="Nenhum vigiado ativo"
        description="Todos os e-mails da lista já foram encerrados. O histórico está em “Todos”."
        action={
          <button type="button" className="btn out adm-btn-sm" onClick={onShowAll}>
            Ver todos
          </button>
        }
      />
    );
  } else if (list.length === 0) {
    body = (
      <AdminEmptyState
        compact
        icon="search"
        title="Nada encontrado"
        description="Nenhum vigiado combina com o filtro ou a busca."
        action={
          <button type="button" className="btn out adm-btn-sm" onClick={onClearFilters}>
            Limpar filtros
          </button>
        }
      />
    );
  } else {
    body = (
      <WatchTriage
        kind="email"
        items={items}
        onStop={(id) => stop.mutateAsync(id)}
        onReactivate={(item) => setReactivating(all.find((watch) => watch.id === item.id) ?? null)}
      />
    );
  }

  return (
    <>
      <AdminSection flush title="Quem estamos vigiando" description="Quando uma destas contas abre sessão, a API cria um alerta.">
        {body}
      </AdminSection>
      {adding ? <WatchDialog onClose={() => onAddingChange(false)} /> : null}
      {reactivating ? <WatchDialog initial={{ email: reactivating.email, reason: reactivating.reason }} onClose={() => setReactivating(null)} /> : null}
    </>
  );
}
