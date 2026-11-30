import { useId, useState } from "react";

import {
  adminToast,
  AdminDialog,
} from "@/components/admin/platform";
import { useWatchIp } from "@/hooks/admin/use-admin-security";
import { describeAdminError } from "@/lib/admin/admin-errors";
import type { SecurityWatchIp } from "@/shared/admin-platform.types";

import {
  DEFAULT_WATCH_DAYS,
  normalizeIp,
  REASON_MAX,
  REASON_MIN,
  WATCH_DURATIONS,
  WATCH_IP_NOTE,
} from "./security-labels";

import "@/styles/admin-security.css";

/** Ativos primeiro; dentro de cada grupo, o mais recente no topo. */
export function sortWatchIps(list: readonly SecurityWatchIp[]): SecurityWatchIp[] {
  return [...list].sort((a, b) => Number(b.active) - Number(a.active) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Diálogo "Vigiar IP": IP exato (IPv4 ou IPv6, sem faixa), motivo (5 a 500) e prazo. Aceita o IP já preenchido (vindo do alerta). */
export function WatchIpDialog({ onClose, initialIp, initialReason }: { onClose: () => void; initialIp?: string; initialReason?: string }) {
  const reactivating = Boolean(initialReason);
  const [ip, setIp] = useState(initialIp ?? "");
  const [reason, setReason] = useState(initialReason ?? "");
  const [days, setDays] = useState<number | null>(DEFAULT_WATCH_DAYS);
  const [touched, setTouched] = useState({ ip: false, reason: false });
  const [error, setError] = useState<string | null>(null);
  const mutation = useWatchIp();
  const ids = { ip: useId(), reason: useId() };

  const normalized = normalizeIp(ip);
  const ipError = normalized ? null : "Informe um IP exato (IPv4 ou IPv6), sem faixa.";
  const reasonError = reason.trim().length < REASON_MIN ? `Descreva o motivo com pelo menos ${REASON_MIN} caracteres.` : null;

  const submit = async () => {
    setTouched({ ip: true, reason: true });
    if (!normalized || reasonError || mutation.isPending) return;
    setError(null);
    try {
      const result = await mutation.mutateAsync({ ip: normalized, reason, ...(days ? { days } : {}) });
      adminToast.success(result.reactivated ? "Vigilância do IP reativada." : "IP adicionado aos vigiados.");
      onClose();
    } catch (failure) {
      setError(describeAdminError(failure));
    }
  };

  return (
    <AdminDialog
      open
      title={reactivating ? "Reativar vigilância do IP" : "Vigiar IP"}
      description={WATCH_IP_NOTE}
      busy={mutation.isPending}
      dirty={!reactivating && (ip.trim() !== "" || reason.trim() !== "")}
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
        <label htmlFor={ids.ip}>IP</label>
        <input
          id={ids.ip}
          className="adm-input adm-sec-mono"
          value={ip}
          readOnly={mutation.isPending || reactivating}
          autoComplete="off"
          spellCheck={false}
          placeholder="203.0.113.7"
          aria-invalid={touched.ip && ipError ? true : undefined}
          data-adm-autofocus
          onChange={(event) => setIp(event.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, ip: true }))}
        />
        <div className="adm-field-foot">
          <span data-error={touched.ip && ipError ? "true" : undefined}>{touched.ip ? (ipError ?? "") : ""}</span>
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
          placeholder="Por que este IP precisa ser vigiado?"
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
