import { useId, useState } from "react";

import { adminToast, AdminDialog } from "@/components/admin/platform";
import { useWatchEmail, useWatchIp } from "@/hooks/admin/use-admin-security";
import { describeAdminError } from "@/lib/admin/admin-errors";

import {
  DEFAULT_WATCH_DAYS,
  normalizeIp,
  REASON_MAX,
  REASON_MIN,
  WATCH_DURATIONS,
} from "./security-labels";

import "@/styles/admin-security.css";

const REASON_SUGGESTIONS = [
  "Suspeita de fraude",
  "Conta suspeita",
  "Ex-colaborador",
  "Acompanhamento",
] as const;

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Descobre o que foi digitado: com "@" é e-mail, senão tenta IP exato. */
export function detectWatchTarget(
  value: string,
): { kind: "email"; value: string } | { kind: "ip"; value: string } | null {
  const text = value.trim();
  if (!text) return null;
  if (text.includes("@"))
    return EMAIL_SHAPE.test(text) ? { kind: "email", value: text } : null;
  const ip = normalizeIp(text);
  return ip ? { kind: "ip", value: ip } : null;
}

/** Diálogo único "Vigiar": um campo que aceita e-mail ou IP, o motivo (5 a 500) e o prazo. */
export function WatchDialog({
  onClose,
  initialValue,
}: {
  onClose: () => void;
  initialValue?: string;
}) {
  const [value, setValue] = useState(initialValue ?? "");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState<number | null>(DEFAULT_WATCH_DAYS);
  const [touched, setTouched] = useState({ value: false, reason: false });
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const email = useWatchEmail();
  const ip = useWatchIp();
  const pending = email.isPending || ip.isPending;
  const ids = { value: useId(), reason: useId(), days: useId() };

  const target = detectWatchTarget(value);
  const valueError = target
    ? null
    : "Informe um e-mail ou um IP exato (sem faixa).";
  const reasonError =
    reason.trim().length < REASON_MIN
      ? `Descreva o motivo com pelo menos ${REASON_MIN} caracteres.`
      : null;

  // Campo vazio só reclama depois de tentar enviar; digitado e inválido reclama ao sair do campo.
  const showValueError =
    Boolean(valueError) &&
    (submitted || (touched.value && value.trim() !== ""));

  // Motivos comuns: um toque preenche (ou acrescenta ao que já foi escrito), e dá para editar.
  const addReason = (text: string) =>
    setReason((current) => {
      const base = current.trim();
      return (base ? `${base}. ${text}` : text).slice(0, REASON_MAX);
    });

  const submit = async () => {
    setTouched({ value: true, reason: true });
    setSubmitted(true);
    if (!target || reasonError || pending) return;
    setError(null);
    try {
      const body = { reason, ...(days ? { days } : {}) };
      const result =
        target.kind === "ip"
          ? await ip.mutateAsync({ ip: target.value, ...body })
          : await email.mutateAsync({ email: target.value, ...body });
      const noun = target.kind === "ip" ? "IP" : "E-mail";
      adminToast.success(
        result.reactivated
          ? "Vigilância reativada."
          : `${noun} adicionado aos vigiados.`,
      );
      onClose();
    } catch (failure) {
      setError(describeAdminError(failure));
    }
  };

  return (
    <AdminDialog
      open
      title="Vigiar"
      description="A sentinela avisa quando houver atividade. Nada é bloqueado."
      busy={pending}
      dirty={value.trim() !== "" || reason.trim() !== ""}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn out"
            disabled={pending}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={() => void submit()}
          >
            {pending ? "Salvando…" : "Vigiar"}
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label htmlFor={ids.value}>E-mail ou IP</label>
        <div className="adm-sec-fieldwrap">
          <input
            id={ids.value}
            className="adm-input"
            value={value}
            readOnly={pending}
            autoComplete="off"
            spellCheck={false}
            placeholder="nome@empresa.com.br ou 203.0.113.7"
            aria-invalid={showValueError ? true : undefined}
            data-adm-autofocus
            onChange={(event) => setValue(event.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, value: true }))}
          />
          {target ? (
            <span className="adm-sec-kind" aria-live="polite">
              {target.kind === "ip" ? "IP" : "E-mail"}
            </span>
          ) : null}
        </div>
        {showValueError ? (
          <div className="adm-field-foot">
            <span data-error="true">{valueError}</span>
          </div>
        ) : null}
      </div>
      <div className="adm-field">
        <label htmlFor={ids.reason}>Motivo</label>
        <div
          className="adm-sec-reasons"
          role="group"
          aria-label="Sugestões de motivo"
        >
          {REASON_SUGGESTIONS.map((text) => (
            <button
              key={text}
              type="button"
              className="adm-sec-reason"
              disabled={pending}
              onClick={() => addReason(text)}
            >
              {text}
            </button>
          ))}
        </div>
        <textarea
          id={ids.reason}
          className="adm-input"
          value={reason}
          maxLength={REASON_MAX}
          readOnly={pending}
          rows={2}
          placeholder="Por que vigiar? Ex.: acompanhamento pós-desligamento"
          aria-invalid={touched.reason && reasonError ? true : undefined}
          onChange={(event) => setReason(event.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, reason: true }))}
        />
        {(touched.reason && reasonError) || reason.length > 0 ? (
          <div className="adm-field-foot">
            <span
              data-error={touched.reason && reasonError ? "true" : undefined}
            >
              {touched.reason ? (reasonError ?? "") : ""}
            </span>
            {reason.length > 0 ? (
              <span className="adm-field-count">
                {reason.length}/{REASON_MAX}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="adm-sec-termrow">
        <div>
          <label htmlFor={ids.days}>Prazo</label>
          <small>
            {days
              ? "Depois disso a vigilância termina sozinha."
              : "Fica ativa até alguém parar."}
          </small>
        </div>
        <select
          id={ids.days}
          className="adm-input adm-sec-select"
          value={days ?? ""}
          disabled={pending}
          onChange={(event) =>
            setDays(
              event.target.value === "" ? null : Number(event.target.value),
            )
          }
        >
          {WATCH_DURATIONS.map((option) => (
            <option key={option.label} value={option.days ?? ""}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <div className="adm-dialog-error" role="alert">
          {error}
        </div>
      ) : null}
    </AdminDialog>
  );
}
