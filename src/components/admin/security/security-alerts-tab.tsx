import { useId, useState } from "react";

import {
  adminToast,
  AdminBadge,
  AdminConfirmDialog,
  AdminDialog,
  AdminSection,
  AdminTable,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import {
  useMarkAlertSeen,
  useMarkAllAlertsSeen,
  useSecurityAlerts,
} from "@/hooks/admin/use-admin-security";
import { describeAdminError } from "@/lib/admin/admin-errors";
import {
  formatDateTime,
  formatInt,
  formatRelativeTime,
} from "@/lib/admin/format";
import type {
  SecurityAlert,
  SecurityAlertStatus,
} from "@/shared/admin-platform.types";

import { AlertDrawer } from "./security-alert-detail";
import { describeAlert } from "./security-alert-view";
import { BulkStatusDialog, isClosedIncident } from "./security-incident";
import {
  INCIDENT_STATUS_LABEL,
  kindLabel,
  matchesKind,
  NOTE_MAX,
  SEVERITY_LABEL,
  SEVERITY_TONE,
  type KindFilter,
  type SeverityFilter,
} from "./security-labels";

import "@/styles/admin-security.css";

/** Diálogo "Marcar como visto": a anotação é opcional (até 500 caracteres). */
function SeenDialog({
  alert,
  onClose,
}: {
  alert: SecurityAlert;
  onClose: () => void;
}) {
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
          <button
            type="button"
            className="btn out"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn"
            disabled={mutation.isPending}
            onClick={() => void submit()}
          >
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
          placeholder="Ex.: conferi com a equipe, foi a própria pessoa."
          data-adm-autofocus
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="adm-field-foot">
          <span
            data-error={error ? "true" : undefined}
            role={error ? "alert" : undefined}
          >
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

/** Quem aparece sob o título: a conta, o IP ou o tipo do alerta. */
function alertWho(alert: SecurityAlert): string {
  const user = alert.user;
  return (
    describeAlert(alert)?.head?.primary ??
    (user
      ? user.name?.trim() || user.email || `Conta #${user.id}`
      : (kindLabel(alert.kind) ?? ""))
  );
}

/** O que a coluna "Situação" diz: o status do incidente; no alerta antigo, só se já foi visto. */
function situation(alert: SecurityAlert): string {
  if (alert.status) return INCIDENT_STATUS_LABEL[alert.status];
  return alert.seen_at ? "Visto" : "Novo";
}

/**
 * Aba "Alertas": a tabela padrão da plataforma (alerta, gravidade, situação, quando); clicar num alerta abre o detalhe numa
 * gaveta, com as ações. O filtro Novos/Abertos/Fechados/Todos, a gravidade, o tipo e o "Marcar todos como vistos" ficam na ilha
 * da tela (`SecurityPage`); o modo "Selecionar" (mudar o status de vários) fica no cabeçalho da lista.
 */
export function SecurityAlertsTab({
  status,
  kind,
  severity,
  onWatchIp,
  confirmAll,
  onConfirmAllChange,
}: {
  status: SecurityAlertStatus;
  severity: SeverityFilter;
  /** Link "Vigiar este IP" do incidente: o pai abre o formulário já com o IP. */
  onWatchIp?: (ip: string) => void;
  /** Filtro por tipo, só no cliente, sobre os alertas já carregados. */
  kind: KindFilter;
  confirmAll: boolean;
  onConfirmAllChange: (open: boolean) => void;
}) {
  const query = useSecurityAlerts(
    status,
    severity === "all" ? undefined : severity,
  );
  const markAll = useMarkAllAlertsSeen();
  const [target, setTarget] = useState<SecurityAlert | null>(null);
  const [allError, setAllError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const [bulk, setBulk] = useState(false);

  const pages = query.data?.pages ?? [];
  const loadedAlerts = pages.flatMap((page) => page.data);
  const alerts = loadedAlerts.filter((alert) => matchesKind(alert.kind, kind));
  const unseen = pages[0]?.meta?.unseen ?? 0;
  const total = pages[pages.length - 1]?.meta?.total ?? alerts.length;
  const current =
    openId === null
      ? null
      : (alerts.find((alert) => alert.id === openId) ?? null);

  // Só incidente aberto (novo ou investigando) pode ser escolhido para mudar o status em massa.
  const selectable = (alert: SecurityAlert) =>
    alert.status !== undefined && !isClosedIncident(alert);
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
      adminToast.success(
        result.marked === 1
          ? "1 alerta marcado como visto."
          : `${formatInt(result.marked)} alertas marcados como vistos.`,
      );
      onConfirmAllChange(false);
    } catch (failure) {
      setAllError(describeAdminError(failure));
    }
  };

  const columns: AdminTableColumn<SecurityAlert>[] = [
    ...(selecting
      ? [
          {
            key: "pick",
            header: "Selecionar",
            headerLabel: "Selecionar",
            width: "44px",
            mobileLabel: "",
            cell: (alert: SecurityAlert) =>
              selectable(alert) ? (
                <input
                  type="checkbox"
                  className="adm-inc-pick"
                  checked={picked.has(alert.id)}
                  aria-label={`Selecionar ${alert.title}`}
                  onChange={() => togglePick(alert.id)}
                />
              ) : null,
          },
        ]
      : []),
    {
      key: "alert",
      header: "Alerta",
      width: "minmax(0, 2.4fr)",
      primary: true,
      cell: (alert) => (
        <button
          type="button"
          className="adm-al-subj"
          data-new={
            alert.seen_at === null && !isClosedIncident(alert)
              ? "true"
              : undefined
          }
          onClick={() =>
            selecting && selectable(alert)
              ? togglePick(alert.id)
              : setOpenId(alert.id)
          }
        >
          <b>{alert.title}</b>
          <small>{alertWho(alert)}</small>
        </button>
      ),
    },
    {
      key: "severity",
      header: "Gravidade",
      width: "110px",
      cell: (alert) => (
        <AdminBadge
          size="sm"
          tone={
            isClosedIncident(alert) || alert.seen_at !== null
              ? "muted"
              : SEVERITY_TONE[alert.severity]
          }
        >
          {SEVERITY_LABEL[alert.severity] ?? alert.severity}
        </AdminBadge>
      ),
    },
    {
      key: "status",
      header: "Situação",
      width: "130px",
      hideBelow: "md",
      cell: (alert) => <span className="adm-al-muted">{situation(alert)}</span>,
    },
    {
      key: "when",
      header: "Quando",
      width: "110px",
      nowrap: true,
      cell: (alert) => {
        const when = alert.last_at ?? alert.created_at;
        return (
          <time
            className="adm-al-muted"
            dateTime={when}
            title={formatDateTime(when)}
          >
            {formatRelativeTime(when)}
          </time>
        );
      },
    },
  ];

  const footer = query.hasNextPage ? (
    <div className="adm-sec-more">
      <button
        type="button"
        className="btn out adm-btn-sm"
        aria-disabled={query.isFetchingNextPage ? true : undefined}
        onClick={() =>
          query.isFetchingNextPage ? undefined : void query.fetchNextPage()
        }
      >
        {query.isFetchingNextPage
          ? "Carregando…"
          : total - loadedAlerts.length > 0
            ? `Carregar mais (${formatInt(total - loadedAlerts.length)})`
            : "Carregar mais"}
      </button>
    </div>
  ) : undefined;

  const empty =
    loadedAlerts.length > 0
      ? {
          title: "Nenhum alerta deste tipo entre os carregados.",
          description:
            "O filtro vale só para os alertas já carregados; use “Carregar mais” para ver outros.",
        }
      : {
          title:
            status === "unseen"
              ? "Nenhum alerta novo. A sentinela está de olho."
              : "Nenhum alerta até agora. A sentinela está de olho.",
        };

  return (
    <>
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
        <AdminTable
          caption="Alertas de segurança"
          columns={columns}
          rows={
            query.isLoading || (query.error && alerts.length === 0)
              ? undefined
              : alerts
          }
          rowKey={(alert) => alert.id}
          loading={query.isLoading}
          error={alerts.length === 0 ? query.error : undefined}
          onRetry={() => void query.refetch()}
          retrying={query.isRefetching}
          empty={empty}
          footer={footer}
        />
      </AdminSection>
      {pickedIds.length > 0 ? (
        <div
          className="adm-sec-bulk"
          role="region"
          aria-label="Seleção de incidentes"
        >
          <span>
            {pickedIds.length === 1
              ? "1 selecionado"
              : `${formatInt(pickedIds.length)} selecionados`}
          </span>
          {pickedIds.length < selectableIds.length ? (
            <button
              type="button"
              className="adm-sec-secondary"
              onClick={() => setPicked(new Set(selectableIds))}
            >
              Selecionar os {formatInt(selectableIds.length)} visíveis
            </button>
          ) : null}
          <button
            type="button"
            className="adm-sec-secondary"
            onClick={() => setPicked(new Set())}
          >
            Limpar
          </button>
          <button
            type="button"
            className="adm-sec-seen"
            onClick={() => setBulk(true)}
          >
            <I n="check" cls="sm" />
            Mudar status
          </button>
        </div>
      ) : null}
      {current ? (
        <AlertDrawer
          key={current.id}
          alert={current}
          onClose={() => setOpenId(null)}
          onMarkSeen={setTarget}
          onWatchIp={onWatchIp}
        />
      ) : null}
      {bulk ? (
        <BulkStatusDialog
          ids={pickedIds}
          onClose={() => setBulk(false)}
          onDone={(failed) => setPicked(new Set(failed))}
        />
      ) : null}
      {target ? (
        <SeenDialog alert={target} onClose={() => setTarget(null)} />
      ) : null}
      <AdminConfirmDialog
        open={confirmAll}
        title="Marcar todos como vistos"
        description={
          unseen === 1
            ? "O alerta novo será marcado como visto."
            : `Os ${formatInt(unseen)} alertas novos serão marcados como vistos.`
        }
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
