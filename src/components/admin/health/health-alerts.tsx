import { AdminInfoPopover, AdminLink, adminLinkFromContract } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { formatInt } from "@/lib/admin/format";
import { ALERT_SEVERITY_LABEL } from "@/lib/admin/labels";
import type { AdminAlert, AdminAlertSeverity } from "@/shared/admin-platform.types";

import { sampleLink } from "./health-links";
import { ALERT_SEVERITIES } from "./health-search";

import "@/styles/admin-health.css";

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** Até 5 exemplos do contrato: só nome/identificador público, nunca dado pessoal. Os que têm tela viram link. */
function Samples({ alert }: { alert: AdminAlert }) {
  if (alert.samples.length === 0) return null;
  const partial = alert.samples.length < alert.count;
  return (
    <div className="adm-health-samples">
      <span>{partial ? `Exemplos (${alert.samples.length} de ${formatInt(alert.count)}):` : "Exemplos:"}</span>
      {alert.samples.map((sample) => {
        const target = sampleLink(sample);
        const content = (
          <>
            {sample.label}
            {sample.detail ? <small>{sample.detail}</small> : null}
          </>
        );
        return target ? (
          <AdminLink key={`${sample.type}:${sample.id}`} to={target} className="adm-health-sample">
            {content}
          </AdminLink>
        ) : (
          <span key={`${sample.type}:${sample.id}`} className="adm-health-sample">
            {content}
          </span>
        );
      })}
    </div>
  );
}

interface HealthRowProps {
  alert: AdminAlert;
  unit: string;
  /** Rótulo da regra: o alerta tem "Regra"; a sugestão, "Limite e regra" (o limite é escolha do produto). */
  ruleLabel: string;
  /** Mostra a gravidade em texto pequeno sob o título (nos alertas o grupo já a diz). */
  showSeverity?: boolean;
}

/**
 * Uma linha simples: título (e a gravidade em texto pequeno, quando não vem do grupo), número de ocorrências e a seta; a
 * linha inteira leva à tela filtrada quando há destino. A descrição, os exemplos, a regra e a origem ficam no "i" ao lado
 * (sem um "Como é calculado" repetido em cada linha).
 */
function HealthRow({ alert, unit, ruleLabel, showSeverity = false }: HealthRowProps) {
  const target = alert.link ? adminLinkFromContract(alert.link) : undefined;
  const inner = (
    <>
      <span className="adm-health-tx">
        <h4>{alert.title}</h4>
        {showSeverity ? <small data-severity={alert.severity}>{ALERT_SEVERITY_LABEL[alert.severity] ?? alert.severity}</small> : null}
      </span>
      <span className="adm-health-c">
        <b>{formatInt(alert.count)}</b>
        <small>{unit}</small>
      </span>
      {target ? <I n="chev" cls="sm adm-health-ch" /> : <span className="adm-health-ch" aria-hidden="true" />}
    </>
  );
  return (
    <div className="adm-health-line">
      {target ? (
        <AdminLink to={target} className="adm-health-row" aria-label={`Ver todos: ${alert.title}`}>
          {inner}
        </AdminLink>
      ) : (
        <div className="adm-health-row">{inner}</div>
      )}
      <AdminInfoPopover prefix="Como é calculado" label={alert.title}>
        <AdminInfoPopover.Paragraph>{alert.description}</AdminInfoPopover.Paragraph>
        {alert.samples.length > 0 ? (
          <AdminInfoPopover.Paragraph>
            <Samples alert={alert} />
          </AdminInfoPopover.Paragraph>
        ) : null}
        <AdminInfoPopover.Paragraph>
          <strong>{ruleLabel}:</strong> {alert.rule}
        </AdminInfoPopover.Paragraph>
        <AdminInfoPopover.Paragraph>
          <strong>Origem:</strong> {alert.source}
        </AdminInfoPopover.Paragraph>
      </AdminInfoPopover>
    </div>
  );
}

/** Alerta: fato objetivo guardado no banco. */
function HealthAlertCard({ alert }: { alert: AdminAlert }) {
  return (
    <article className="adm-health-alert" data-severity={alert.severity} aria-label={alert.title}>
      <HealthRow alert={alert} unit={plural(alert.count, "ocorrência", "ocorrências")} ruleLabel="Regra" />
    </article>
  );
}

/**
 * Alertas agrupados por gravidade (crítico, atenção, informativo); grupo sem alerta não aparece. A gravidade é dita uma
 * vez, no título do grupo ("Crítico · 2"): o cartão não repete em selo.
 */
export function HealthAlertGroups({ alerts }: { alerts: readonly AdminAlert[] }) {
  const groups: Array<{ severity: AdminAlertSeverity; items: AdminAlert[] }> = ALERT_SEVERITIES.map((severity) => ({
    severity,
    items: alerts.filter((alert) => alert.severity === severity),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="adm-health-groups">
      {groups.map((group) => (
        <section className="adm-health-group" key={group.severity} aria-label={`Alertas: ${ALERT_SEVERITY_LABEL[group.severity]}`}>
          <h3>
            {ALERT_SEVERITY_LABEL[group.severity]}
            <span> · {formatInt(group.items.length)}</span>
          </h3>
          <div className="adm-health-list">
            {group.items.map((alert) => (
              <HealthAlertCard key={alert.id} alert={alert} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Sugestão: heurística com limite escolhido pelo produto, não um fato confirmado. Mesma linha do alerta. */
function HealthSuggestionRow({ suggestion }: { suggestion: AdminAlert }) {
  return (
    <li className="adm-health-sug" aria-label={suggestion.title}>
      <HealthRow alert={suggestion} unit={plural(suggestion.count, "caso", "casos")} ruleLabel="Limite e regra" showSeverity />
    </li>
  );
}

export function HealthSuggestionList({ suggestions }: { suggestions: readonly AdminAlert[] }) {
  return (
    <ul className="adm-health-sugs">
      {suggestions.map((suggestion) => (
        <HealthSuggestionRow key={suggestion.id} suggestion={suggestion} />
      ))}
    </ul>
  );
}
