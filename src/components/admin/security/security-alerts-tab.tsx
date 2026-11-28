import { Fragment, useId, useMemo, useState } from "react";

import {
  adminToast,
  AdminConfirmDialog,
  AdminDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminSection,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useMarkAlertSeen, useMarkAllAlertsSeen, useSecurityAlerts, useSecuritySummary } from "@/hooks/admin/use-admin-security";
import { describeAdminError } from "@/lib/admin/admin-errors";
import { civilDateInSaoPaulo, formatDate, formatInt, parseInstant } from "@/lib/admin/format";
import type { SecurityAlert, SecurityAlertStatus } from "@/shared/admin-platform.types";

import { AlertDetail, AlertDetailEmpty } from "./security-alert-detail";
import { describeAlert } from "./security-alert-view";
import { BulkStatusDialog, isClosedIncident } from "./security-incident";
import { kindLabel, matchesKind, NOTE_MAX, type KindFilter, type SeverityFilter } from "./security-labels";
import { timeOfDay, TriageLayout, URGENCY_LABEL } from "./security-triage";

import "@/styles/admin-security.css";

/** Diálogo "Marcar como visto": a anotação é opcional (até 500 caracteres). */
function SeenDialog({ alert, onClose }: { alert: SecurityAlert; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mutation = useMarkAlertSeen();
  const id = useId();

  const submit = async () => {
    if (mutation.isPending) return;
    setError(null);
    try {
      await mutation.mutateAsync({ alertId: alert.id, note });
      adminToast.success("Alerta marcado como visto.");
      onClose();
    } catch (failure) {
      setError(describeAdminError(failure));
    }
  };

  return (
    <AdminDialog
      open
      title="Marcar como visto"
      description={alert.title}
      busy={mutation.isPending}
      dirty={note.trim() !== ""}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" disabled={mutation.isPending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={mutation.isPending} onClick={() => void submit()}>
            {mutation.isPending ? "Salvando…" : "Marcar como visto"}
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label htmlFor={id}>
          Anotação <span>(opcional)</span>
        </label>
        <textarea
          id={id}
          className="adm-input"
          value={note}
          maxLength={NOTE_MAX}
          readOnly={mutation.isPending}
          placeholder="Ex.: conferi com o time, foi a própria pessoa."
          data-adm-autofocus
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="adm-field-foot">
          <span data-error={error ? "true" : undefined} role={error ? "alert" : undefined}>
            {error ?? ""}
          </span>
          <span className="adm-field-count">
            {note.length}/{NOTE_MAX}
          </span>
        </div>
      </div>
    </AdminDialog>
  );
}

/** "Hoje", "Ontem" ou a data: o título de cada dia na lista (dia no fuso de São Paulo). */
function dayLabel(iso: string, now: number): string {
  const day = civilDateInSaoPaulo(parseInstant(iso) ?? new Date(iso));
  if (day === civilDateInSaoPaulo(now)) return "Hoje";
  if (day === civilDateInSaoPaulo(now - 86_400_000)) return "Ontem";
  return formatDate(iso);
}

/** Uma linha da lista: o essencial (título, quem, urgência e hora). O resto está no detalhe, à direita. */
function AlertListItem({
  alert,
  active,
  picking,
  picked,
  onOpen,
  onTogglePick,
}: {
  alert: SecurityAlert;
  active: boolean;
  /** Modo "Selecionar" ligado e este alerta pode ser escolhido. */
  picking: boolean;
  picked: boolean;
  onOpen: (id: number) => void;
  onTogglePick: (id: number) => void;
}) {
  const view = describeAlert(alert);
  const seen = alert.seen_at !== null;
  const closed = isClosedIncident(alert);
  const user = alert.user;
  const who = view?.head?.primary ?? (user ? user.name?.trim() || user.email || `Conta #${user.id}` : (kindLabel(alert.kind) ?? ""));
  const when = alert.last_at ?? alert.created_at;
  return (
    <li className="adm-tl" data-active={active ? "true" : undefined} data-severity={alert.severity} data-seen={seen ? "true" : undefined} data-closed={closed ? "true" : undefined}>
      {picking ? (
        <label className="adm-tl-pickwrap">
          <input type="checkbox" className="adm-inc-pick" checked={picked} aria-label={`Selecionar ${alert.title}`} onChange={() => onTogglePick(alert.id)} />
        </label>
      ) : (
        <span className="adm-tl-ico" aria-hidden="true">
          <I n={view?.icon ?? view?.tagIcon ?? "shield"} />
        </span>
      )}
      <button type="button" className="adm-tl-main" aria-current={active ? "true" : undefined} onClick={() => (picking ? onTogglePick(alert.id) : onOpen(alert.id))}>
        <span className="adm-tl-title">{alert.title}</span>
        <span className="adm-tl-sub">{who}</span>
      </button>
      <span className="adm-tl-side">
        <span className="adm-tl-urgency" data-severity={alert.severity}>
          {URGENCY_LABEL[alert.severity] ?? alert.severity}
        </span>
        <time dateTime={when}>{timeOfDay(when)}</time>
      </span>
    </li>
  );
}

/**
 * Aba "Alertas": triagem em duas colunas. À esquerda a lista compacta (por dia, "Carregar mais"); à direita o detalhe do alerta
 * escolhido, com as ações. O filtro Novos/Abertos/Fechados/Todos, a gravidade, o tipo e o "Marcar todos como vistos" ficam na ilha
 * da tela (`SecurityPage`); o modo "Selecionar" (mudar o status de vários) fica no cabeçalho da lista.
 */
export function SecurityAlertsTab({
  status,
  kind,
  severity,
  onFocusUrgent,
  onWatchIp,
  confirmAll,
  onConfirmAllChange,
}: {
  status: SecurityAlertStatus;
  severity: SeverityFilter;
  /** "Ver agora" na faixa de urgência: o pai troca os filtros para Abertos + Alta. */
  onFocusUrgent: () => void;
  /** Link "Vigiar este IP" do incidente: o pai abre o formulário já com o IP. */
  onWatchIp?: (ip: string) => void;
  /** Filtro por tipo, só no cliente, sobre os alertas já carregados. */
  kind: KindFilter;
  confirmAll: boolean;
  onConfirmAllChange: (open: boolean) => void;
}) {
  const query = useSecurityAlerts(status, severity === "all" ? undefined : severity);
  const summary = useSecuritySummary();
  const needsAction = summary.data?.needs_action ?? 0;
  const markAll = useMarkAllAlertsSeen();
  const [target, setTarget] = useState<SecurityAlert | null>(null);
  const [allError, setAllError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const [bulk, setBulk] = useState(false);

  const now = useMemo(() => Date.now(), [query.dataUpdatedAt]);
  const pages = query.data?.pages ?? [];
  const loadedAlerts = pages.flatMap((page) => page.data);
  const alerts = loadedAlerts.filter((alert) => matchesKind(alert.kind, kind));
  const unseen = pages[0]?.meta?.unseen ?? 0;
  const total = pages[pages.length - 1]?.meta?.total ?? alerts.length;
  const current = alerts.find((alert) => alert.id === openId) ?? alerts[0] ?? null;

  // Só incidente aberto (novo ou investigando) pode ser escolhido para mudar o status em massa.
  const selectable = (alert: SecurityAlert) => alert.status !== undefined && !isClosedIncident(alert);
  const selectableIds = alerts.filter(selectable).map((alert) => alert.id);
  const pickedIds = selectableIds.filter((id) => picked.has(id));
  const togglePick = (id: number) =>
    setPicked((value) => {
      const next = new Set(value);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const closeAll = () => {
    if (markAll.isPending) return;
    onConfirmAllChange(false);
    setAllError(null);
  };
  const runAll = async () => {
    setAllError(null);
    try {
      const result = await markAll.mutateAsync();
      adminToast.success(result.marked === 1 ? "1 alerta marcado como visto." : `${formatInt(result.marked)} alertas marcados como vistos.`);
      onConfirmAllChange(false);
    } catch (failure) {
      setAllError(describeAdminError(failure));
    }
  };

  const more = query.hasNextPage ? (
    <div className="adm-sec-more">
      <button type="button" className="btn out adm-btn-sm" aria-disabled={query.isFetchingNextPage ? true : undefined} onClick={() => (query.isFetchingNextPage ? undefined : void query.fetchNextPage())}>
        {query.isFetchingNextPage ? "Carregando…" : total - loadedAlerts.length > 0 ? `Carregar mais (${formatInt(total - loadedAlerts.length)})` : "Carregar mais"}
      </button>
    </div>
  ) : null;

  let list;
  if (query.isLoading) list = <AdminListSkeleton variant="alerts" rows={4} ariaLabel="Carregando alertas…" />;
  else if (query.error && alerts.length === 0) list = <AdminErrorState compact error={query.error} onRetry={() => void query.refetch()} retrying={query.isRefetching} />;
  else if (alerts.length === 0 && loadedAlerts.length > 0) {
    list = (
      <>
        <AdminEmptyState compact icon="shield" title="Nenhum alerta deste tipo entre os carregados." description="O filtro vale só para os alertas já carregados; use “Carregar mais” para ver outros." />
        {more}
      </>
    );
  } else if (alerts.length === 0) {
    list = <AdminEmptyState compact icon="shield" title={status === "unseen" ? "Nenhum alerta novo. A sentinela está de olho." : "Nenhum alerta até agora. A sentinela está de olho."} />;
  } else {
    list = (
      <>
        <ul className="adm-tl-list" aria-label="Alertas de segurança">
          {alerts.map((alert, index) => {
            const label = dayLabel(alert.created_at, now);
            const header = index === 0 || label !== dayLabel(alerts[index - 1].created_at, now);
            return (
              <Fragment key={alert.id}>
                {header ? (
                  <li role="presentation" className="adm-tl-day">
                    {label}
                  </li>
                ) : null}
                <AlertListItem
                  alert={alert}
                  active={current?.id === alert.id}
                  picking={selecting && selectable(alert)}
                  picked={picked.has(alert.id)}
                  onOpen={(id) => {
                    setOpenId(id);
                    setMobileOpen(true);
                  }}
                  onTogglePick={togglePick}
                />
              </Fragment>
            );
          })}
        </ul>
        {more}
      </>
    );
  }

  return (
    <>
      {needsAction > 0 ? (
        <p className="adm-sec-needs" role="status">
          <span>
            <b>Precisa de ação agora:</b> {needsAction === 1 ? "1 incidente de gravidade alta aberto" : `${formatInt(needsAction)} incidentes de gravidade alta abertos`}
          </span>
          {status === "open" && severity === "high" ? null : (
            <button type="button" className="adm-sec-secondary" onClick={onFocusUrgent}>
              Ver agora
            </button>
          )}
        </p>
      ) : null}
      <AdminSection
        flush
        title="Alertas"
        description="A sentinela só avisa: não bloqueia nem suspende ninguém."
        actions={
          selectableIds.length > 0 || selecting ? (
            <button
              type="button"
              className="adm-sec-secondary"
              aria-pressed={selecting}
              onClick={() => {
                setSelecting((value) => !value);
                setPicked(new Set());
              }}
            >
              {selecting ? "Cancelar seleção" : "Selecionar"}
            </button>
          ) : null
        }
      >
        <TriageLayout
          detailOpen={mobileOpen}
          list={list}
          detail={current ? <AlertDetail key={current.id} alert={current} onMarkSeen={setTarget} onWatchIp={onWatchIp} onBack={() => setMobileOpen(false)} /> : <AlertDetailEmpty />}
        />
      </AdminSection>
      {pickedIds.length > 0 ? (
        <div className="adm-sec-bulk" role="region" aria-label="Seleção de incidentes">
          <span>{pickedIds.length === 1 ? "1 selecionado" : `${formatInt(pickedIds.length)} selecionados`}</span>
          {pickedIds.length < selectableIds.length ? (
            <button type="button" className="adm-sec-secondary" onClick={() => setPicked(new Set(selectableIds))}>
              Selecionar os {formatInt(selectableIds.length)} visíveis
            </button>
          ) : null}
          <button type="button" className="adm-sec-secondary" onClick={() => setPicked(new Set())}>
            Limpar
          </button>
          <button type="button" className="adm-sec-seen" onClick={() => setBulk(true)}>
            <I n="check" cls="sm" />
            Mudar status
          </button>
        </div>
      ) : null}
      {bulk ? <BulkStatusDialog ids={pickedIds} onClose={() => setBulk(false)} onDone={(failed) => setPicked(new Set(failed))} /> : null}
      {target ? <SeenDialog alert={target} onClose={() => setTarget(null)} /> : null}
      <AdminConfirmDialog
        open={confirmAll}
        title="Marcar todos como vistos"
        description={unseen === 1 ? "O alerta novo será marcado como visto." : `Os ${formatInt(unseen)} alertas novos serão marcados como vistos.`}
        confirmLabel="Marcar todos"
        pendingLabel="Marcando…"
        tone="neutral"
        reason={false}
        pending={markAll.isPending}
        error={allError}
        onConfirm={() => void runAll()}
        onClose={closeAll}
      />
    </>
  );
}
