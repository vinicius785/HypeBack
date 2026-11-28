import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

import { adminToast, AdminAvatar, AdminConfirmDialog } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { describeAdminError } from "@/lib/admin/admin-errors";
import { formatDate, formatDateTime, formatRelativeTime } from "@/lib/admin/format";

import { expiryDaysText, watchExpiry } from "./security-labels";
import { TriageLayout } from "./security-triage";
import { WatchActivityPanel } from "./security-watch-activity";

import "@/styles/admin-security.css";

/** Um e-mail ou um IP sob vigilância, no formato que a triagem entende. */
export interface WatchItem {
  id: number;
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

/**
 * Triagem de vigiados (e-mails ou IPs): lista à esquerda, e à direita o detalhe com o motivo, o prazo, as ações e a atividade
 * registrada, tudo na mesma coluna (sem gaveta). A lista, o filtro e o "Vigiar" ficam com quem chama.
 */
export function WatchTriage({
  items,
  kind,
  onStop,
  onReactivate,
}: {
  items: WatchItem[];
  kind: "email" | "ip";
  /** Para de vigiar; rejeita com o erro da API (a mensagem aparece no diálogo). */
  onStop: (id: number) => Promise<unknown>;
  onReactivate: (item: WatchItem) => void;
}) {
  const navigate = useNavigate();
  const [openId, setOpenId] = useState<number | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [target, setTarget] = useState<WatchItem | null>(null);
  const [pending, setPending] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const current = items.find((item) => item.id === openId) ?? items[0] ?? null;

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
      await onStop(target.id);
      adminToast.success(kind === "ip" ? "Pronto: o IP deixou de ser vigiado." : "Pronto: a conta deixou de ser vigiada.");
      setTarget(null);
    } catch (failure) {
      setStopError(describeAdminError(failure));
    } finally {
      setPending(false);
    }
  };

  const list: ReactNode = (
    <ul className="adm-tl-list" aria-label={kind === "ip" ? "IPs vigiados" : "E-mails vigiados"}>
      {items.map((item) => (
        <li key={item.id} className="adm-tl" data-active={current?.id === item.id ? "true" : undefined} data-closed={item.active ? undefined : "true"}>
          <span className="adm-tl-ico" aria-hidden="true">
            {kind === "ip" ? <I n="eye" /> : <AdminAvatar name={item.accountName ?? item.label} photo={item.photo} size={36} />}
          </span>
          <button
            type="button"
            className="adm-tl-main"
            aria-current={current?.id === item.id ? "true" : undefined}
            onClick={() => {
              setOpenId(item.id);
              setMobileOpen(true);
            }}
          >
            <span className={`adm-tl-title${item.mono ? " adm-sec-mono" : ""}`}>{item.label}</span>
            <span className="adm-tl-sub">{item.accountName ?? (item.lastActivityAt ? `Última atividade ${formatRelativeTime(item.lastActivityAt)}` : "Sem atividade ainda")}</span>
          </button>
          <span className="adm-tl-side">
            <span className="adm-tl-urgency" data-state={item.active ? "on" : "off"}>
              {item.active ? "Ativo" : "Inativo"}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );

  let detail: ReactNode = null;
  if (current) {
    const expiry = watchExpiry({ active: current.active, expires_at: current.expiresAt });
    const variation = current.accountEmail && current.accountEmail.trim().toLowerCase() !== current.label.trim().toLowerCase() ? current.accountEmail : null;
    detail = (
      <article className="adm-td" key={current.id} aria-label={`Vigiado: ${current.label}`}>
        <button type="button" className="adm-td-back" onClick={() => setMobileOpen(false)}>
          <I n="chev" cls="sm" />
          Voltar
        </button>
        <header className="adm-td-head">
          <span className="adm-td-ico" aria-hidden="true">
            {kind === "ip" ? <I n="eye" /> : <AdminAvatar name={current.accountName ?? current.label} photo={current.photo} size={48} />}
          </span>
          <div className="adm-td-title">
            <h2 className={current.mono ? "adm-sec-mono" : undefined}>{current.label}</h2>
            <p>
              {current.accountName ? <b>{current.accountName}</b> : kind === "email" ? <span>Ainda sem conta</span> : null}
              {variation ? <span>Conta: {variation}</span> : null}
            </p>
          </div>
          <span className="adm-td-urgency" data-state={current.active ? "on" : "off"}>
            {current.active ? "Ativo" : "Inativo"}
          </span>
        </header>

        <p className="adm-td-meta">
          <span>
            Vigiado desde {formatDate(current.createdAt)} ({formatRelativeTime(current.createdAt)})
          </span>
          {!current.active && current.deactivatedAt ? <span>parou em {formatDate(current.deactivatedAt)}</span> : null}
          <span className="adm-td-expiry" data-state={expiry.state}>
            {expiry.state === "none" ? (
              current.active ? "Sem prazo" : "Vigilância encerrada"
            ) : expiry.state === "ended" ? (
              <>Prazo encerrado em {formatDate(expiry.iso)}</>
            ) : (
              <>
                Vigiado até {formatDate(expiry.iso)}
                {expiry.state === "soon" ? <b> · {expiryDaysText(expiry.daysLeft)}</b> : null}
              </>
            )}
          </span>
          <span>
            {current.lastActivityAt ? (
              <>
                Última atividade <time dateTime={current.lastActivityAt}>{formatDateTime(current.lastActivityAt)}</time>
              </>
            ) : (
              "Nenhuma atividade ainda"
            )}
          </span>
        </p>

        <p className="adm-td-what">{current.reason}</p>

        <div className="adm-td-actions">
          {current.active ? (
            <button type="button" className="adm-td-ghost" onClick={() => setTarget(current)}>
              Parar de vigiar
            </button>
          ) : (
            <button type="button" className="adm-td-primary" onClick={() => onReactivate(current)}>
              Reativar vigilância
            </button>
          )}
          {current.accountId ? (
            <button type="button" className="adm-td-ghost" onClick={() => void navigate({ to: "/admin/users/$userId", params: { userId: String(current.accountId) } } as never)}>
              Ver conta
            </button>
          ) : null}
        </div>

        <section className="adm-td-sec">
          <h3>Atividade registrada</h3>
          <WatchActivityPanel watch={{ id: current.id, email: current.label }} kind={kind} />
        </section>
      </article>
    );
  }

  return (
    <>
      <TriageLayout detailOpen={mobileOpen} list={list} detail={detail} />
      <AdminConfirmDialog
        open={target !== null}
        title="Parar de vigiar"
        description={kind === "ip" ? "O IP deixa de gerar alertas. O histórico fica guardado." : "A conta deixa de gerar alertas. O histórico fica guardado."}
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
