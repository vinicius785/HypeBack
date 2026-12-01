import { useEffect, useRef, useState, type ReactNode } from "react";

import { I } from "@/components/prototype/ui";

/** "em 59 min", "em 2 h 10 min", "em 3 dias"; no passado, "já passou do horário". Atualiza sozinho a cada 30 s. */
export function useCountdown(iso: string | null | undefined, active: boolean): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [active, iso]);
  if (!active || !iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  const minutes = Math.round((target - now) / 60_000);
  if (minutes <= 0) return "já passou do horário marcado";
  if (minutes < 60) return `começa em ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `começa em ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  const days = Math.round(hours / 24);
  return `começa em ${days} ${days === 1 ? "dia" : "dias"}`;
}

interface MenuItem {
  label: string;
  icon: string;
  danger?: boolean;
  onClick: () => void;
}

/** Menu "···" do cabeçalho: guarda o que é destrutivo (cancelar, remover) fora da vista. */
export function LiveMoreMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (items.length === 0) return null;
  return (
    <div className={`lvc-more${open ? " open" : ""}`} ref={root}>
      <button type="button" className="lvc-dots" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <I n="more" />
      </button>
      {open ? (
        <div className="lvc-menu" role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={item.danger ? "dng" : ""}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              <I n={item.icon} cls="sm" />
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface ChecklistItem {
  label: string;
  hint: string;
  state: "ok" | "todo" | "optional";
}

/** O que falta antes de ir ao vivo, em uma olhada. */
export function LiveChecklist({ items, action }: { items: ChecklistItem[]; action?: ReactNode }) {
  return (
    <section className="lvc-card" aria-label="Antes de ir ao vivo">
      <h4>Antes de ir ao vivo</h4>
      <ul className="lvc-ck">
        {items.map((item) => (
          <li key={item.label} data-state={item.state}>
            <span aria-hidden="true">{item.state === "ok" ? <I n="check" cls="sm" /> : null}</span>
            <div>
              <b>{item.label}</b>
              <small>{item.hint}</small>
            </div>
          </li>
        ))}
      </ul>
      {action}
    </section>
  );
}

export interface BarItem {
  label: string;
  icon: ReactNode;
  on?: boolean;
  disabled?: boolean;
  danger?: boolean;
  /** Nome para leitor de tela quando difere do rótulo visível. */
  aria?: string;
  onClick?: () => void;
}

/** Barra de controles do estúdio, no pé do palco: ícone sobre o rótulo, como nos estúdios de transmissão. */
export function ControlBar({ items, hint }: { items: BarItem[]; hint?: string }) {
  return (
    <div className="lvk-barw">
      <div className="lvk-bar" role="toolbar" aria-label="Controles do estúdio">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            className={`${item.on ? "on" : ""}${item.danger ? " dng" : ""}`.trim()}
            disabled={item.disabled}
            aria-label={item.aria}
            aria-pressed={item.on === undefined ? undefined : item.on}
            onClick={item.onClick}
          >
            <span>{item.icon}</span>
            {item.label}
          </button>
        ))}
      </div>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

export type StudioPanel = "chat" | "about" | "stats" | "encoder";

/** Trilho de abas à direita do estúdio (Chat, Detalhes, Métricas, Transmissão). */
export function StudioRail({ tabs, value, onChange }: { tabs: Array<{ id: StudioPanel; label: string; icon: string }>; value: StudioPanel; onChange: (id: StudioPanel) => void }) {
  return (
    <nav className="lvk-rail" role="tablist" aria-label="Painéis do estúdio" aria-orientation="vertical">
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" aria-selected={value === tab.id} className={value === tab.id ? "on" : ""} onClick={() => onChange(tab.id)}>
          <I n={tab.icon} />
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

/** Horas, minutos e segundos até `iso` (zerado se já passou). Atualiza a cada segundo enquanto `active`. */
export function useClock(iso: string | null | undefined, active: boolean): { h: string; m: string; s: string; late: boolean } | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, iso]);
  if (!active || !iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  const left = Math.max(0, Math.floor((target - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return { h: pad(Math.floor(left / 3600)), m: pad(Math.floor((left % 3600) / 60)), s: pad(left % 60), late: target <= now };
}

/** Palco quando ainda não há vídeo: capa desfocada ao fundo e a informação que importa no centro. */
export function LivePoster({ cover, title, host, whenLabel, clock, icon, message }: { cover?: string | null; title: string; host?: string | null; whenLabel?: string | null; clock?: { h: string; m: string; s: string; late: boolean } | null; icon: string; message: string }) {
  return (
    <div className="lvk-poster">
      {cover ? <img src={cover} alt="" className="lvk-poster-bg" /> : null}
      <div className="lvk-poster-in">
        {clock ? (
          <>
            <small className="lvk-eyebrow">{clock.late ? "Era para começar agora" : "Começa em"}</small>
            <div className="lvk-clock" role="timer" aria-label={`${clock.h} horas, ${clock.m} minutos e ${clock.s} segundos`}>
              <span>
                <b>{clock.h}</b>
                <small>horas</small>
              </span>
              <i>:</i>
              <span>
                <b>{clock.m}</b>
                <small>min</small>
              </span>
              <i>:</i>
              <span>
                <b>{clock.s}</b>
                <small>seg</small>
              </span>
            </div>
          </>
        ) : (
          <>
            <span className="lvc-ic">
              <I n={icon} />
            </span>
            <b className="lvc-st">{message}</b>
          </>
        )}
        <h2>{title}</h2>
        <div className="lvk-chips">
          {whenLabel ? (
            <span>
              <I n="cal" cls="sm" />
              {whenLabel}
            </span>
          ) : null}
          {host ? (
            <span>
              <I n="user" cls="sm" />
              {host}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Faixa abaixo do palco, antes da live: o que está pronto e o que falta (no lugar de controles desativados). */
export function LiveReadyBar({ items }: { items: ChecklistItem[] }) {
  const done = items.filter((item) => item.state === "ok").length;
  return (
    <div className="lvk-ready" role="status">
      <b>
        {done} de {items.length} prontos
      </b>
      <ul>
        {items.map((item) => (
          <li key={item.label} data-state={item.state} title={item.hint}>
            <span aria-hidden="true">{item.state === "ok" ? <I n="check" cls="sm" /> : null}</span>
            {item.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Faixa de números abaixo do palco depois da live. */
export function LiveSummaryBar({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div className="lvk-ready lvk-sumbar">
      {items.map((item) => (
        <div key={item.label}>
          <b>{item.value}</b>
          <small>{item.label}</small>
        </div>
      ))}
    </div>
  );
}

/** Aba "Detalhes": capa, descrição e os dados da live em lista. */
export function LiveDetails({ cover, title, description, rows }: { cover?: string | null; title: string; description?: string | null; rows: Array<{ icon: string; label: string; value: string }> }) {
  return (
    <div className="lvk-det">
      <div className="lvk-det-cv">{cover ? <img src={cover} alt={`Capa de ${title}`} /> : <span>Sem capa</span>}</div>
      <h3>{title}</h3>
      {description ? <p className="lvs-ds">{description}</p> : <p className="lvc-none">Sem descrição.</p>}
      <dl>
        {rows.map((row) => (
          <div key={row.label}>
            <dt>
              <I n={row.icon} cls="sm" />
              {row.label}
            </dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
