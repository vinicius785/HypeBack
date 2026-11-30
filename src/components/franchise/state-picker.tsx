import { useId, useMemo, useRef, useState } from "react";

import { I } from "@/components/prototype/ui";
import { BRAZILIAN_STATES } from "@/shared/data/brazilian-states-cities";

import "@/styles/franchise.css";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

interface Props {
  id: string;
  /** Sigla escolhida ("SP") ou vazio. */
  value: string;
  onChange: (uf: string) => void;
  invalid?: boolean;
}

/**
 * Seletor de estado para formulários em pop-up: um botão (sigla e nome) que abre a lista logo abaixo, no próprio formulário (sem
 * balão flutuante, que o pop-up cortaria), com busca por nome ou sigla. Setas e Enter escolhem; Esc fecha.
 */
export function StatePicker({ id, value, onChange, invalid = false }: Props) {
  const listId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const current = BRAZILIAN_STATES.find((s) => s.code === value);
  const shown = useMemo(() => {
    const q = norm(query);
    return q ? BRAZILIAN_STATES.filter((s) => norm(`${s.name} ${s.code}`).includes(q)) : BRAZILIAN_STATES;
  }, [query]);

  const toggle = () => {
    if (open) return setOpen(false);
    setQuery("");
    setActive(Math.max(0, BRAZILIAN_STATES.findIndex((s) => s.code === value)));
    setOpen(true);
    setTimeout(() => searchRef.current?.focus(), 0);
  };
  const pick = (code: string) => {
    onChange(code);
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && open && shown[active]) {
      e.preventDefault();
      pick(shown[active].code);
    }
  };

  return (
    <div className="fr-sp" onKeyDown={onKey}>
      <button type="button" id={id} className="fr-sp-btn" data-invalid={invalid ? "true" : undefined} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={toggle}>
        <span className={current ? undefined : "fr-sp-ph"}>{current ? `${current.code} · ${current.name}` : "Escolha o estado"}</span>
        <I n="chevdown" cls="sm" />
      </button>
      {open ? (
        <div className="fr-sp-box">
          <label className="fr-sp-q">
            <I n="search" cls="sm" />
            <input ref={searchRef} type="search" placeholder="Buscar estado" aria-label="Buscar estado" value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
          </label>
          <ul id={listId} role="listbox" aria-label="Estados">
            {shown.length === 0 ? (
              <li className="fr-sp-empty">Nenhum estado encontrado.</li>
            ) : (
              shown.map((s, i) => (
                <li key={s.code} role="option" aria-selected={s.code === value} className={`${s.code === value ? "on" : ""}${i === active ? " act" : ""}`} onMouseEnter={() => setActive(i)} onClick={() => pick(s.code)}>
                  <b>{s.code}</b>
                  <span>{s.name}</span>
                  {s.code === value ? <I n="check" cls="sm" /> : null}
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
