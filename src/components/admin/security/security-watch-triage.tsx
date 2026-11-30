import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import {
  adminToast,
  AdminBadge,
  AdminConfirmDialog,
  AdminDrawer,
  AdminTable,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { describeAdminError } from "@/lib/admin/admin-errors";
import {
  formatDate,
  formatDateTime,
  formatRelativeTime,
} from "@/lib/admin/format";

import { watchExpiry } from "./security-labels";
import { WatchActivityPanel } from "./security-watch-activity";

import "@/styles/admin-security.css";

/** Um e-mail ou um IP sob vigilância, no formato que a triagem entende. */
export interface WatchItem {
  id: number;
  /** De onde vem: um e-mail ou um IP (os dois convivem na mesma lista). */
  kind: "email" | "ip";
  /** O e-mail ou o IP. */
  label: string;
  mono?: boolean;
  /** Nome da conta (só e-mail), quando já existe. */
  accountName?: string | null;
  accountId?: number | null;
  accountEmail?: string | null;
  photo?: string | null;
  reason: string;
  active: boolean;
  createdAt: string;
  deactivatedAt: string | null;
  expiresAt?: string | null;
  lastActivityAt?: string | null;
}

const KIND_LABEL = { email: "E-mail", ip: "IP" } as const;
const itemKey = (item: WatchItem) => `${item.kind}:${item.id}`;

/** O que a coluna "Prazo" diz: até quando a vigilância vale. */
function termText(item: WatchItem): string {
  const expiry = watchExpiry({
    active: item.active,
    expires_at: item.expiresAt,
  });
  if (expiry.state === "none") return item.active ? "Sem prazo" : "Encerrada";
  if (expiry.state === "ended") return `Encerrou em ${formatDate(expiry.iso)}`;
  return `Até ${formatDate(expiry.iso)}`;
}

/**
 * Vigiados (e-mails e IPs juntos): a mesma tabela dos alertas; clicar numa linha abre o detalhe numa gaveta, com o motivo, o prazo,
 * a atividade registrada e as ações no rodapé. A busca, o filtro e o "Vigiar" ficam com quem chama.
 */
export function WatchTriage({
  items,
  onStop,
  onReactivate,
}: {
  items: WatchItem[];
  /** Para de vigiar; rejeita com o erro da API (a mensagem aparece no diálogo). */
  onStop: (item: WatchItem) => Promise<unknown>;
  onReactivate: (item: WatchItem) => void;
}) {
  const navigate = useNavigate();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [target, setTarget] = useState<WatchItem | null>(null);
  const [pending, setPending] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const current =
    openKey === null
      ? null
      : (items.find((item) => itemKey(item) === openKey) ?? null);

  const closeStop = () => {
    if (pending) return;
    setTarget(null);
    setStopError(null);
  };
  const runStop = async () => {
    if (!target) return;
    setPending(true);
    setStopError(null);
    try {
      await onStop(target);
      adminToast.success(
        target.kind === "ip"
          ? "Pronto: o IP deixou de ser vigiado."
          : "Pronto: a conta deixou de ser vigiada.",
      );
      setTarget(null);
    } catch (failure) {
      setStopError(describeAdminError(failure));
    } finally {
      setPending(false);
    }
  };

  const columns: AdminTableColumn<WatchItem>[] = [
    {
      key: "watch",
      header: "Vigiado",
      width: "minmax(0, 2.4fr)",
      primary: true,
      cell: (item) => (
        <button
          type="button"
          className="adm-al-subj"
          data-new={item.active ? "true" : undefined}
          onClick={() => setOpenKey(itemKey(item))}
        >
          <b className={item.mono ? "adm-sec-mono" : undefined}>{item.label}</b>
          <small>
            {KIND_LABEL[item.kind]}
            {item.accountName ? ` · ${item.accountName}` : ""}
          </small>
        </button>
      ),
    },
    {
      key: "state",
      header: "Situação",
      width: "110px",
      cell: (item) => (
        <AdminBadge size="sm" tone={item.active ? "ok" : "muted"}>
          {item.active ? "Ativo" : "Inativo"}
        </AdminBadge>
      ),
    },
    {
      key: "term",
      header: "Prazo",
      width: "150px",
      hideBelow: "md",
      cell: (item) => <span className="adm-al-muted">{termText(item)}</span>,
    },
    {
      key: "last",
      header: "Última atividade",
      width: "140px",
      nowrap: true,
      cell: (item) =>
        item.lastActivityAt ? (
          <time
            className="adm-al-muted"
            dateTime={item.lastActivityAt}
            title={formatDateTime(item.lastActivityAt)}
          >
            {formatRelativeTime(item.lastActivityAt)}
          </time>
        ) : (
          <span className="adm-al-muted">Nenhuma</span>
        ),
    },
  ];

  const footer = current ? (
    <>
      {current.accountId ? (
        <button
          type="button"
          className="btn out"
          onClick={() =>
            void navigate({
              to: "/admin/users/$userId",
              params: { userId: String(current.accountId) },
            } as never)
          }
        >
          Ver conta
        </button>
      ) : null}
      {current.active ? (
        <button
          type="button"
          className="btn out"
          onClick={() => setTarget(current)}
        >
          Parar de vigiar
        </button>
      ) : (
        <button
          type="button"
          className="btn"
          onClick={() => onReactivate(current)}
        >
          Reativar vigilância
        </button>
      )}
    </>
  ) : undefined;

  const variation =
    current?.accountEmail &&
    current.accountEmail.trim().toLowerCase() !==
      current.label.trim().toLowerCase()
      ? current.accountEmail
      : null;

  return (
    <>
      <AdminTable
        caption="Vigiados"
        columns={columns}
        rows={items}
        rowKey={itemKey}
      />
      {current ? (
        <AdminDrawer
          open
          onClose={() => setOpenKey(null)}
          size="lg"
          title={current.label}
          description={[
            KIND_LABEL[current.kind],
            current.accountName,
            variation ? `Conta: ${variation}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          footer={footer}
        >
          <article className="adm-td" aria-label={`Vigiado: ${current.label}`}>
            <p className="adm-td-meta">
              <AdminBadge size="sm" tone={current.active ? "ok" : "muted"}>
                {current.active ? "Ativo" : "Inativo"}
              </AdminBadge>
            </p>

            <section className="adm-td-sec" data-first="true">
              <h3>Motivo</h3>
              <p className="adm-td-what">{current.reason}</p>
            </section>

            <dl className="adm-td-rows adm-td-rows-3">
              <div>
                <dt>Vigiado desde</dt>
                <dd>{formatDate(current.createdAt)}</dd>
              </div>
              <div>
                <dt>
                  {!current.active && current.deactivatedAt
                    ? "Parou em"
                    : "Prazo"}
                </dt>
                <dd>
                  {!current.active && current.deactivatedAt
                    ? formatDate(current.deactivatedAt)
                    : termText(current)}
                </dd>
              </div>
              <div>
                <dt>Última atividade</dt>
                <dd>
                  {current.lastActivityAt ? (
                    <time dateTime={current.lastActivityAt}>
                      {formatRelativeTime(current.lastActivityAt)}
                    </time>
                  ) : (
                    "Nenhuma"
                  )}
                </dd>
              </div>
            </dl>

            <section className="adm-td-sec">
              <h3>Atividade dos últimos 30 dias</h3>
              <WatchActivityPanel
                watch={{ id: current.id, email: current.label }}
                kind={current.kind}
              />
            </section>
          </article>
        </AdminDrawer>
      ) : null}
      <AdminConfirmDialog
        open={target !== null}
        title="Parar de vigiar"
        description={
          target?.kind === "ip"
            ? "O IP deixa de gerar alertas. O histórico fica guardado."
            : "A conta deixa de gerar alertas. O histórico fica guardado."
        }
        confirmLabel="Parar de vigiar"
        pendingLabel="Parando…"
        tone="neutral"
        reason={false}
        pending={pending}
        error={stopError}
        onConfirm={() => void runStop()}
        onClose={closeStop}
      />
    </>
  );
}
