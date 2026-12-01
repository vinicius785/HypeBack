import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { AdminPlanFeature } from "@/shared/admin-plans.types";

interface Props {
  features: readonly AdminPlanFeature[];
  /** Nome do plano, para o leitor de tela. */
  planName: string;
  onPick: (feature: AdminPlanFeature) => void;
}

const norm = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Seletor de funcionalidade com busca (nome, descrição ou chave), setas, Enter e Esc. Abre numa folha logo abaixo do botão. */
export function FeaturePicker({ features, planName, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const matches = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return features;
    return features.filter((f) => norm(`${f.name} ${f.description ?? ""} ${f.key}`).includes(q));
  }, [features, query]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };
  const pick = (feature: AdminPlanFeature) => {
    onPick(feature);
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches[active]) pick(matches[active]);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };

  return (
    <div className="adm-fpick" ref={root}>
      <button type="button" className="adm-plancard-add" aria-haspopup="listbox" aria-expanded={open} aria-label={`Adicionar funcionalidade ao plano ${planName}`} onClick={() => (open ? close() : setOpen(true))}>
        + Adicionar funcionalidade
      </button>
      {open ? (
        <div className="adm-fpick-sheet">
          <input
            ref={input}
            className="adm-fpick-search"
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={matches[active] ? `${listId}-${matches[active].id}` : undefined}
            placeholder="Buscar funcionalidade…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <ul id={listId} role="listbox" aria-label="Funcionalidades disponíveis">
            {matches.map((feature, index) => (
              <li key={feature.id} id={`${listId}-${feature.id}`} role="option" aria-selected={index === active} data-active={index === active || undefined} onMouseEnter={() => setActive(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(feature)}>
                <b>{feature.name}</b>
                <small>{feature.description ?? feature.key}</small>
              </li>
            ))}
            {matches.length === 0 ? <li className="adm-fpick-none">Nenhuma funcionalidade encontrada</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
