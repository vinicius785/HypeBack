import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { CountUp } from "@/components/home/count-up";
import { Av, I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";

export interface GroupMenuItem {
  id: string;
  label: string;
  icon: string;
  onSelect: () => void;
  disabled?: boolean;
  /** Linha divisória antes do item. */
  separatorBefore?: boolean;
  tone?: "danger";
}

export interface GroupTile {
  label: string;
  value: ReactNode;
  /** Pontinho aceso (ex.: entrada automática ligada). */
  on?: boolean;
}

export type GroupSummaryView = "sum" | "part";

export interface GroupSummaryCardProps {
  id: string;
  name: string;
  /** "Grupo privado da campanha", "Grupo da comunidade"… */
  subtitle: string;
  description?: string | null;
  coverUrl?: string | null;
  /** Selo ao lado do nome (grupo oficial). */
  badge?: ReactNode;
  /** Quantos já estão no grupo. */
  joined: number;
  /** Quantos deveriam estar (candidatos da campanha): liga a barra e o "%". Sem ele, só a contagem. */
  total?: number;
  tiles: readonly GroupTile[];
  canWrite: boolean;
  addLabel: string;
  onAdd?: () => void;
  menuHeading?: string;
  menuItems: readonly GroupMenuItem[];
  view: GroupSummaryView;
  onViewChange: (view: GroupSummaryView) => void;
  /** Subtítulo da visão de participantes. */
  participantsSubtitle: string;
  /** Conteúdo da visão de participantes (filtros, busca, lista…). */
  participants: ReactNode;
  /** Entre o cabeçalho e a contagem (ex.: o input de capa escondido). */
  children?: ReactNode;
}

/**
 * O cartão do grupo, igual nos grupos de campanha e nos do Admin: capa e nome, descrição, quantos participantes, duas etiquetas de
 * situação, "Ver participantes", "Adicionar" e o menu "⋯". "Ver participantes" troca o resumo pela lista (que cada lado monta).
 */
export function GroupSummaryCard(p: GroupSummaryCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  // O cartão corta o que sai dele: o menu abre para baixo se couber e, se não, para o lado com mais espaço (e rola se ainda faltar).
  const [menuPlace, setMenuPlace] = useState<{ up: boolean; maxHeight?: number }>({ up: false });
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const menu = menuRef.current?.querySelector<HTMLElement>(".cfm");
    const card = cardRef.current;
    if (!menu || !card || !menuRef.current) return;
    const button = menuRef.current.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const need = menu.scrollHeight + 12;
    const below = box.bottom - button.bottom;
    const above = button.top - box.top;
    const up = below < need && above > below;
    const room = (up ? above : below) - 12;
    setMenuPlace({ up, maxHeight: room < need ? Math.max(120, room) : undefined });
  }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const pct = p.total ? Math.min(100, Math.round((p.joined / p.total) * 100)) : 0;
  const logo = p.coverUrl ? <img src={getUploadUrl(p.coverUrl)} alt="" /> : <Av name={p.name} size={64} />;

  return (
    <section ref={cardRef} className="gcard" data-view={p.view} aria-label={`Resumo do grupo ${p.name}`}>
      <div className="gv gv-sum" inert={p.view !== "sum"}>
        <div className="gcard-top" style={{ ["--i" as string]: 0 }}>
          <span className="gcard-lg">{logo}</span>
          <div className="gcard-id">
            <h3 title={p.name}>
              {p.name}
              {p.badge}
            </h3>
            <small>{p.subtitle}</small>
          </div>
        </div>
        {p.children}
        {p.description ? (
          <p className="gdesc" style={{ ["--i" as string]: 1 }}>
            {p.description}
          </p>
        ) : null}

        <div className="gsum" style={{ ["--i" as string]: 2 }}>
          <div className="gsum-n">
            <b>
              <CountUp value={p.joined} />
            </b>
            <span>{p.total !== undefined ? `de ${p.total} participantes no grupo` : p.joined === 1 ? "participante no grupo" : "participantes no grupo"}</span>
            {p.total ? <em>{pct}%</em> : null}
          </div>
          {p.total !== undefined ? (
            <div className="gsum-bar" role="progressbar" aria-label="Participantes que já entraram no grupo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <i style={{ width: `${pct}%` }} />
            </div>
          ) : null}
        </div>

        <div className="gtiles" style={{ ["--i" as string]: 3 }}>
          {p.tiles.map((t) => (
            <div key={t.label} className="gtile">
              <small>{t.label}</small>
              <b className={t.on ? "on" : ""}>
                {t.on !== undefined ? <i aria-hidden="true" /> : null}
                {t.value}
              </b>
            </div>
          ))}
        </div>

        <div className="gcard-act" style={{ ["--i" as string]: 4 }}>
          <button type="button" className="gview" onClick={() => p.onViewChange("part")}>
            <I n="users" cls="sm" />
            <span>Ver participantes</span>
            <I n="chev" cls="sm" />
          </button>
          {p.canWrite && p.onAdd ? (
            <button type="button" className="gadd" onClick={p.onAdd} aria-label={p.addLabel}>
              <I n="plus" cls="sm" />
              Adicionar
            </button>
          ) : null}
          <div className={`cfw bcd-menu gcard-menu${menuOpen ? " open" : ""}${menuOpen && menuPlace.up ? " up" : ""}`} ref={menuRef}>
            <button type="button" className="bcd-dots" aria-label={`Configurar o grupo ${p.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
              <I n="more" />
            </button>
            {menuOpen ? (
              <div className="cfm right gm" role="menu" style={menuPlace.maxHeight ? { maxHeight: menuPlace.maxHeight } : undefined}>
                {p.menuHeading ? <p className="gm-h">{p.menuHeading}</p> : null}
                {p.menuItems.map((item) => (
                  <div key={item.id} style={{ display: "contents" }}>
                    {item.separatorBefore ? <hr /> : null}
                    <button
                      type="button"
                      role="menuitem"
                      className={`gm-it${item.tone === "danger" ? " red" : ""}`}
                      disabled={item.disabled}
                      onClick={() => {
                        setMenuOpen(false);
                        item.onSelect();
                      }}
                    >
                      <I n={item.icon} cls="sm" />
                      {item.label}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="gv gv-part" inert={p.view !== "part"} id={`gpart-${p.id}`}>
        <header className="gpv-h">
          <button type="button" className="gpv-back" onClick={() => p.onViewChange("sum")} aria-label="Voltar ao resumo do grupo">
            <I n="chevl" cls="sm" />
          </button>
          <div>
            <b>Participantes</b>
            <small>{p.participantsSubtitle}</small>
          </div>
        </header>
        {p.participants}
      </div>
    </section>
  );
}
