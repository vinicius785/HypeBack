import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { AdminBadge, AdminDrawer } from "@/components/admin/platform";
import {
  formatDateTime,
  formatInt,
  formatRelativeTime,
} from "@/lib/admin/format";
import {
  isWatchedLoginAlert,
  type SecurityAlert,
  type SecurityIncidentLink,
  type SecurityRouteHit,
} from "@/shared/admin-platform.types";

import { describeAlert } from "./security-alert-view";
import {
  incidentRoutes,
  isClosedIncident,
  repeatText,
  StatusDialog,
} from "./security-incident";
import {
  channelLabel,
  INCIDENT_STATUS_LABEL,
  kindLabel,
  OUTCOME_LABEL,
  routeCount,
  SEVERITY_LABEL,
  SEVERITY_TONE,
} from "./security-labels";
import { timeOfDay } from "./security-triage";
import { WatchActivityDrawer } from "./security-watch-activity";

import "@/styles/admin-security.css";

/** Quem aparece no topo do detalhe: a conta, o IP ou o texto do tipo. */
function whoHeading(
  alert: SecurityAlert,
): { primary: string; secondary?: string; mono?: boolean } | null {
  const view = describeAlert(alert);
  const user = alert.user;
  const name = user?.name?.trim();
  if (view?.person) {
    const who = user
      ? name || user.email || `Conta #${user.id}`
      : view.person.fallback;
    return {
      primary: `${view.person.label} ${who}`.trim(),
      secondary: user && name ? (user.email ?? undefined) : undefined,
    };
  }
  if (view?.head)
    return {
      primary: view.head.primary,
      secondary: view.head.secondary,
      mono: view.head.mono,
    };
  if (user)
    return {
      primary: user.email || name || `Conta #${user.id}`,
      secondary: user.email && name ? name : undefined,
    };
  return null;
}

/**
 * O detalhe de um alerta, numa gaveta. De cima para baixo: o que aconteceu, o que fazer, os detalhes e para onde ir; as ações que
 * decidem (resolver, marcar como visto, mudar status) ficam fixas no rodapé. Serve para o incidente novo e para o alerta antigo:
 * o que não vem, não aparece. Tudo é texto: o React escapa.
 */
export function AlertDrawer({
  alert,
  onClose,
  onMarkSeen,
  onWatchIp,
}: {
  alert: SecurityAlert;
  onClose: () => void;
  onMarkSeen: (alert: SecurityAlert) => void;
  onWatchIp?: (ip: string) => void;
}) {
  const navigate = useNavigate();
  const [changing, setChanging] = useState<"resolved" | "any" | null>(null);
  const [activity, setActivity] = useState<{
    id: number;
    email: string;
  } | null>(null);
  const view = describeAlert(alert);
  const seen = alert.seen_at !== null;
  const closed = isClosedIncident(alert);
  const isIncident = alert.status !== undefined;
  const { explanation, who, how } = alert;
  const heading = whoHeading(alert);
  const when = alert.last_at ?? alert.created_at;
  const channel = isWatchedLoginAlert(alert)
    ? channelLabel(alert.details?.channel)
    : null;
  const routes: SecurityRouteHit[] = incidentRoutes(alert, view?.routes);
  const statuses = Object.entries(how?.by_status ?? {}).filter(
    ([, count]) => typeof count === "number",
  );
  const outcome =
    how?.outcome === "blocked"
      ? "blocked"
      : how?.outcome === "passed"
        ? "passed"
        : null;
  const others = who?.other_incidents_30d ?? 0;
  const links = (alert.links ?? []).filter(
    (link) =>
      link?.label &&
      (link.kind !== "watch_ip" ||
        (onWatchIp !== undefined && Boolean(link.ip))),
  );
  const todo = [explanation?.assessment, explanation?.action].filter(
    Boolean,
  ) as string[];
  const chips = view?.chips ?? [];
  const user = alert.user;
  const kind = kindLabel(alert.kind);

  // Detalhes: as linhas do tipo do alerta + quem (IP e conta), sem repetir o que uma linha já mostra.
  const rows = [...(view?.details ?? [])].map((row) => ({
    label: row.label,
    value: row.value,
    mono: row.mono,
    pre: row.pre,
    wide: row.wide,
  }));
  const shown = rows.map((row) => String(row.value ?? "")).join("\n");
  if (who?.ip && !shown.includes(who.ip))
    rows.push({
      label: "IP",
      value: who.ip,
      mono: true,
      pre: false,
      wide: false,
    });
  const whoName = who?.user
    ? who.user.name?.trim() || who.user.email || `Conta #${who.user.id}`
    : null;
  if (whoName && !shown.includes(whoName))
    rows.push({
      label: "Conta",
      value: whoName,
      mono: false,
      pre: false,
      wide: false,
    });

  const facts = [
    alert.status && alert.status !== "new"
      ? INCIDENT_STATUS_LABEL[alert.status]
      : null,
    channel,
    repeatText(alert),
    outcome ? OUTCOME_LABEL[outcome] : null,
    seen ? `Visto em ${formatDateTime(alert.seen_at)}` : null,
  ].filter(Boolean) as string[];

  const openLink = (link: SecurityIncidentLink) => {
    const userId = link.user_id ?? who?.user?.id ?? alert.user?.id;
    if (link.kind === "watch_ip") {
      if (link.ip) {
        onClose();
        onWatchIp?.(link.ip);
      }
    } else if (link.kind === "shield")
      void navigate({
        to: "/admin/security",
        search: { tab: "shield" },
      } as never);
    else if (userId) {
      void navigate(
        link.kind === "sessions"
          ? ({
              to: "/admin/users/$userId",
              params: { userId: String(userId) },
              search: { tab: "sessions" },
            } as never)
          : ({
              to: "/admin/users/$userId",
              params: { userId: String(userId) },
            } as never),
      );
    }
  };

  // Para onde ir: levam para outra tela ou gaveta, então ficam no corpo, como links.
  const goTo: { key: string; label: string; run: () => void }[] = [];
  if (view?.action)
    goTo.push({
      key: "action",
      label: view.action.label,
      run: () =>
        void navigate({
          to: view.action!.to,
          search: view.action!.search,
        } as never),
    });
  if (alert.watchlist_id)
    goTo.push({
      key: "activity",
      label: "Ver atividade",
      run: () =>
        setActivity({
          id: alert.watchlist_id as number,
          email: user?.email ?? "Conta vigiada",
        }),
    });
  // "Abrir conta" do tipo do alerta já leva à mesma conta: não repete.
  const actionOpensAccount = Boolean(
    view?.action && /users/.test(String(view.action.to)),
  );
  if (user && !actionOpensAccount)
    goTo.push({
      key: "account",
      label: "Ver conta",
      run: () =>
        void navigate({
          to: "/admin/users/$userId",
          params: { userId: String(user.id) },
        } as never),
    });
  // Pôr em vigia: o e-mail da conta e o IP do alerta abrem o formulário "Vigiar" já preenchido.
  const watchEmail = user?.email?.trim() || who?.user?.email?.trim() || null;
  const watchIpValue =
    who?.ip ??
    (typeof (alert.details as { ip?: unknown } | null | undefined)?.ip === "string" ? ((alert.details as { ip: string }).ip) : null);
  if (onWatchIp && watchEmail)
    goTo.push({
      key: "watch-email",
      label: "Vigiar este e-mail",
      run: () => {
        onClose();
        onWatchIp(watchEmail);
      },
    });
  if (onWatchIp && watchIpValue)
    goTo.push({
      key: "watch-ip",
      label: "Vigiar este IP",
      run: () => {
        onClose();
        onWatchIp(watchIpValue);
      },
    });
  // Só um atalho para a conta: "Abrir conta", "Ver conta" e o link da API levam ao mesmo lugar.
  const isAccountLink = (label: string) =>
    /^(ver|abrir) conta$/i.test(label.trim());
  links.forEach((link, index) => {
    if (
      isAccountLink(link.label) &&
      goTo.some((item) => isAccountLink(item.label))
    )
      return;
    // O "Vigiar este IP" do alerta (já montado acima) e o da API são o mesmo atalho.
    if (
      link.kind === "watch_ip" &&
      goTo.some((item) => item.key === "watch-ip")
    )
      return;
    goTo.push({
      key: `link-${index}`,
      label: link.label,
      run: () => openLink(link),
    });
  });

  const footer = (
    <>
      {isIncident ? (
        <button
          type="button"
          className="btn out"
          onClick={() => setChanging("any")}
        >
          Mudar status
        </button>
      ) : null}
      {!seen ? (
        <button
          type="button"
          className="btn out"
          onClick={() => onMarkSeen(alert)}
        >
          Marcar como visto
        </button>
      ) : null}
      {isIncident && !closed ? (
        <button
          type="button"
          className="btn"
          onClick={() => setChanging("resolved")}
        >
          Resolver
        </button>
      ) : null}
    </>
  );

  return (
    <>
      <AdminDrawer
        open
        onClose={onClose}
        size="lg"
        title={alert.title}
        description={[
          heading?.primary,
          heading?.secondary,
          `${timeOfDay(when)} · ${formatRelativeTime(when)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        footer={isIncident || !seen ? footer : undefined}
      >
        <article className="adm-td" aria-label={`Alerta: ${alert.title}`}>
          <p className="adm-td-meta">
            <span
              role="img"
              aria-label={`Gravidade ${SEVERITY_LABEL[alert.severity] ?? alert.severity}${kind ? `, ${kind}` : ""}`}
            >
              <AdminBadge
                size="sm"
                tone={closed || seen ? "muted" : SEVERITY_TONE[alert.severity]}
              >
                {SEVERITY_LABEL[alert.severity] ?? alert.severity}
              </AdminBadge>
            </span>
            {kind ? <span>{kind}</span> : null}
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </p>

          {explanation?.what || view?.summary ? (
            <section className="adm-td-sec" data-first="true">
              <p className="adm-td-what">
                {explanation?.what ?? view?.summary}
              </p>
              {chips.length > 0 ? (
                <p className="adm-td-chips">
                  {chips.map((chip) => (
                    <span key={chip.text}>{chip.text}</span>
                  ))}
                </p>
              ) : null}
            </section>
          ) : null}

          {todo.length > 0 && !closed ? (
            <section className="adm-td-todo">
              <h3>O que fazer</h3>
              {todo.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </section>
          ) : null}

          {rows.length > 0 ||
          others > 0 ||
          routes.length > 0 ||
          statuses.length > 0 ? (
            <details className="adm-td-more">
              <summary>Detalhes técnicos</summary>
              {rows.length > 0 || others > 0 ? (
                <div className="adm-td-block">
                  {rows.length > 0 ? (
                    <dl className="adm-td-rows">
                      {rows.map((row) => (
                        <div
                          key={row.label}
                          data-wide={row.wide ? "true" : undefined}
                        >
                          <dt>{row.label}</dt>
                          <dd
                            className={
                              `${row.mono ? "adm-sec-mono" : ""}${row.pre ? " adm-sec-details-reason" : ""}`.trim() ||
                              undefined
                            }
                          >
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {others > 0 ? (
                    <p className="adm-td-muted">
                      {others === 1
                        ? "1 outro incidente"
                        : `${formatInt(others)} outros incidentes`}{" "}
                      do mesmo autor nos últimos 30 dias.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {routes.length > 0 || statuses.length > 0 ? (
                <div className="adm-td-block">
                  <h3>Rotas mais chamadas</h3>
                  {routes.length > 0 ? (
                    <ul
                      className="adm-sec-routes"
                      aria-label="Rotas mais chamadas"
                    >
                      {routes.map((hit, index) => (
                        <li key={`${index}-${hit.route}`}>
                          <code>{hit.route}</code>
                          <span>{formatInt(routeCount(hit))}×</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {statuses.length > 0 ? (
                    <p className="adm-td-muted" aria-label="Por status">
                      {statuses
                        .map(
                          ([code, count]) => `${code} · ${formatInt(count)}×`,
                        )
                        .join("  ·  ")}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </details>
          ) : null}

          {alert.note ? <p className="adm-td-note">“{alert.note}”</p> : null}

          {goTo.length > 0 ? (
            <section className="adm-td-sec">
              <h3>Ir para</h3>
              <p className="adm-td-goto">
                {goTo.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="adm-sec-more-toggle"
                    onClick={item.run}
                  >
                    {item.label}
                  </button>
                ))}
              </p>
            </section>
          ) : null}
        </article>
      </AdminDrawer>
      {changing ? (
        <StatusDialog
          alert={alert}
          initial={changing === "resolved" ? "resolved" : undefined}
          onClose={() => setChanging(null)}
        />
      ) : null}
      {activity ? (
        <WatchActivityDrawer
          watch={activity}
          onClose={() => setActivity(null)}
        />
      ) : null}
    </>
  );
}
