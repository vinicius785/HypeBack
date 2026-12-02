import { useId, useState } from "react";

import { adminToast, AdminDialog } from "@/components/admin/platform";
import { useSetAlertStatus } from "@/hooks/admin/use-admin-security";
import { describeAdminError } from "@/lib/admin/admin-errors";
import { formatDateTime, formatInt } from "@/lib/admin/format";
import type { SecurityAlert, SecurityIncidentStatus, SecurityRouteHit } from "@/shared/admin-platform.types";

import { INCIDENT_STATUS_LABEL, NOTE_MAX } from "./security-labels";

/** Horas e minutos no fuso de São Paulo, para "última às 14:32". */
function timeOfDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(date);
}

/** "repetiu 12 vezes, última às 14:32" — só quando o incidente se repetiu. */
export function repeatText(alert: SecurityAlert): string | null {
  const times = alert.occurrences ?? 0;
  if (times < 2) return null;
  const last = alert.last_at ? `, última às ${timeOfDay(alert.last_at)}` : "";
  return `repetiu ${formatInt(times)} vezes${last}`;
}

/** Rotas (já limpas, no máximo 5) vindas do incidente ou, no alerta antigo, do descritor do tipo. */
export function incidentRoutes(alert: SecurityAlert, fallback?: SecurityRouteHit[]): SecurityRouteHit[] {
  const source = alert.how?.top_routes ?? fallback ?? [];
  return source.filter((hit) => typeof hit?.route === "string" && hit.route !== "").slice(0, 5);
}

/** Incidente já tratado (resolvido ou falso positivo): fica recolhido e discreto. */
export function isClosedIncident(alert: SecurityAlert): boolean {
  return alert.status === "resolved" || alert.status === "false_positive";
}

const STATUS_CHOICES: readonly SecurityIncidentStatus[] = ["investigating", "resolved", "false_positive", "new"];

const STATUS_HELP: Record<SecurityIncidentStatus, string> = {
  investigating: "Alguém está olhando. Conta como visto e continua aberto.",
  resolved: "Já foi tratado. Conta como visto e sai dos abertos.",
  false_positive: "Não era ataque. Conta como visto e sai dos abertos.",
  new: "Reabre o incidente: volta a contar como novo.",
};

/** Diálogo "Mudar status" do incidente, com anotação opcional (até 500). */
export function StatusDialog({ alert, onClose, initial }: { alert: SecurityAlert; onClose: () => void; initial?: SecurityIncidentStatus }) {
  const current = alert.status ?? "new";
  const choices = STATUS_CHOICES.filter((choice) => choice !== current);
  const [status, setStatus] = useState<SecurityIncidentStatus>(initial && choices.includes(initial) ? initial : (choices[0] ?? "resolved"));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mutation = useSetAlertStatus();
  const selectId = useId();
  const noteId = useId();

  const submit = async () => {
    if (mutation.isPending) return;
    setError(null);
    try {
      await mutation.mutateAsync({ alertId: alert.id, status, note });
      adminToast.success(status === "new" ? "Incidente reaberto." : `Incidente marcado como ${INCIDENT_STATUS_LABEL[status].toLowerCase()}.`);
      onClose();
    } catch (failure) {
      setError(describeAdminError(failure));
    }
  };

  return (
    <AdminDialog
      open
      title="Mudar status"
      description={`${alert.title} · hoje: ${INCIDENT_STATUS_LABEL[current]}${alert.last_at ? ` · última vez ${formatDateTime(alert.last_at)}` : ""}`}
      busy={mutation.isPending}
      dirty={note.trim() !== ""}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" disabled={mutation.isPending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={mutation.isPending} onClick={() => void submit()}>
            {mutation.isPending ? "Salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label htmlFor={selectId}>Novo status</label>
        <select id={selectId} className="adm-input" value={status} disabled={mutation.isPending} onChange={(event) => setStatus(event.target.value as SecurityIncidentStatus)}>
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice === "new" ? "Reabrir (novo)" : INCIDENT_STATUS_LABEL[choice]}
            </option>
          ))}
        </select>
        <div className="adm-field-foot">
          <span>{STATUS_HELP[status]}</span>
        </div>
      </div>
      <div className="adm-field">
        <label htmlFor={noteId}>
          Anotação <span>(opcional)</span>
        </label>
        <textarea
          id={noteId}
          className="adm-input"
          value={note}
          maxLength={NOTE_MAX}
          readOnly={mutation.isPending}
          placeholder="Ex.: era a equipe de QA testando o login."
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

const BULK_CHOICES: readonly SecurityIncidentStatus[] = ["investigating", "resolved", "false_positive"];

/** Muda o status de vários incidentes de uma vez (um PATCH por incidente). O que falhar continua selecionado. */
export function BulkStatusDialog({ ids, onClose, onDone }: { ids: number[]; onClose: () => void; onDone: (failed: number[]) => void }) {
  const [status, setStatus] = useState<SecurityIncidentStatus>("resolved");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mutation = useSetAlertStatus();
  const selectId = useId();
  const noteId = useId();

  const submit = async () => {
    if (mutation.isPending) return;
    setError(null);
    const results = await Promise.allSettled(ids.map((alertId) => mutation.mutateAsync({ alertId, status, note })));
    const failed = ids.filter((_, index) => results[index].status === "rejected");
    const done = ids.length - failed.length;
    if (done > 0) adminToast.success(done === 1 ? "1 incidente atualizado." : `${formatInt(done)} incidentes atualizados.`);
    if (failed.length === 0) {
      onDone([]);
      onClose();
      return;
    }
    const firstFailure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    setError(`${failed.length === 1 ? "1 incidente não foi atualizado" : `${formatInt(failed.length)} incidentes não foram atualizados`}: ${describeAdminError(firstFailure?.reason)}`);
    onDone(failed);
  };

  return (
    <AdminDialog
      open
      title="Mudar status dos selecionados"
      description={ids.length === 1 ? "1 incidente selecionado" : `${formatInt(ids.length)} incidentes selecionados`}
      busy={mutation.isPending}
      dirty={note.trim() !== ""}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" disabled={mutation.isPending} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn" disabled={mutation.isPending} onClick={() => void submit()}>
            {mutation.isPending ? "Salvando…" : "Aplicar a todos"}
          </button>
        </>
      }
    >
      <div className="adm-field">
        <label htmlFor={selectId}>Novo status</label>
        <select id={selectId} className="adm-input" value={status} disabled={mutation.isPending} onChange={(event) => setStatus(event.target.value as SecurityIncidentStatus)}>
          {BULK_CHOICES.map((choice) => (
            <option key={choice} value={choice}>
              {INCIDENT_STATUS_LABEL[choice]}
            </option>
          ))}
        </select>
        <div className="adm-field-foot">
          <span>{STATUS_HELP[status]}</span>
        </div>
      </div>
      <div className="adm-field">
        <label htmlFor={noteId}>
          Anotação <span>(opcional, vale para todos)</span>
        </label>
        <textarea id={noteId} className="adm-input" value={note} maxLength={NOTE_MAX} readOnly={mutation.isPending} onChange={(event) => setNote(event.target.value)} />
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
