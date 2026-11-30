import { useEffect, useId, useMemo, useRef, useState } from "react";

import { I } from "@/components/prototype/ui";
import type { FranchiseUnit } from "@/shared/services/franchise";

import "@/styles/franchise.css";

const SEARCH_MIN = 6;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const initials = (name: string) =>
  name
    .replace(/^unidade\s+/i, "")
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

interface Props {
  units: readonly FranchiseUnit[] | undefined;
  value: string | null;
  onChange: (unitId: string) => void;
}

/**
 * Seletor da unidade: um botão com a unidade atual (nome e cidade) que abre uma lista com busca (a busca só aparece quando há
 * muitas unidades). Esc ou clicar fora fecha; as setas percorrem a lista e Enter escolhe.
 */
export function UnitPicker({ units, value, onChange }: Props) {
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const all = units ?? [];
  const current = all.find((u) => u.id === value);
  const shown = useMemo(() => {
    const q = norm(query);
    return q ? all.filter((u) => norm(`${u.name} ${u.city} ${u.state}`).includes(q)) : all;
  }, [all, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const openList = () => {
    setQuery("");
    setActive(Math.max(0, all.findIndex((u) => u.id === value)));
    setOpen(true);
    setTimeout(() => searchRef.current?.focus(), 0);
  };
  const pick = (unit: FranchiseUnit) => {
    onChange(unit.id);
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && shown[active]) {
      e.preventDefault();
      pick(shown[active]);
    }
  };

  return (
    <div className="fr-up" ref={root} onKeyDown={onKey}>
      <button
        type="button"
        className="fr-up-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Unidade: ${current ? `${current.name}, ${current.city}/${current.state}` : "carregando"}`}
        disabled={!units}
        onClick={() => (open ? setOpen(false) : openList())}
      >
        <span className="fr-up-av" aria-hidden="true">{current ? initials(current.name) : "…"}</span>
        <span className="fr-up-tx">
          <b>{current?.name ?? "Carregando…"}</b>
          {current ? <small>{current.city}/{current.state}</small> : null}
        </span>
        <I n="chevdown" cls="sm" />
      </button>

      {open ? (
        <div className="fr-up-pop">
          {all.length >= SEARCH_MIN ? (
            <label className="fr-up-q">
              <I n="search" cls="sm" />
              <input ref={searchRef} type="search" placeholder="Buscar unidade" aria-label="Buscar unidade" value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
            </label>
          ) : null}
          <ul id={listId} role="listbox" aria-label="Unidades">
            {shown.length === 0 ? (
              <li className="fr-up-empty">Nenhuma unidade encontrada.</li>
            ) : (
              shown.map((u, i) => (
                <li key={u.id} role="option" aria-selected={u.id === value} className={`${u.id === value ? "on" : ""}${i === active ? " act" : ""}`} onMouseEnter={() => setActive(i)} onClick={() => pick(u)}>
                  <span className="fr-up-av" aria-hidden="true">{initials(u.name)}</span>
                  <span className="fr-up-tx">
                    <b>{u.name}</b>
                    <small>{u.city}/{u.state}</small>
                  </span>
                  {u.id === value ? <I n="check" cls="sm" /> : null}
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
