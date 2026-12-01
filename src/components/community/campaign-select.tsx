import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { I } from "@/components/prototype/ui";

export interface CampaignOption {
  id: string;
  title: string;
}

interface Props {
  options: readonly CampaignOption[];
  value: string;
  onChange: (id: string) => void;
  /** Texto do botão enquanto nada está escolhido. */
  placeholder: string;
  /** Primeira opção "limpa a escolha" (ex.: "Todas as campanhas"); sem ela, o valor vazio é "ainda não escolhi". */
  allLabel?: string;
  ariaLabel: string;
  tabIndex?: number;
}

const norm = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Seletor de campanha da Comunidade: botão em pílula e uma folha com busca, setas, Enter e Esc. A folha é desenhada fora
 * da barra (portal no `.pv`), porque a barra recorta o que passa dela ao recolher.
 */
export function CampaignSelect({ options, value, onChange, placeholder, allLabel, ariaLabel, tabIndex }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const items = useMemo(() => {
    const q = norm(query.trim());
    const found = q ? options.filter((o) => norm(o.title).includes(q)) : options;
    return allLabel && !q ? [{ id: "", title: allLabel }, ...found] : [...found];
  }, [options, query, allLabel]);

  const selected = options.find((o) => o.id === value);
  const label = selected?.title ?? (value === "" && allLabel ? allLabel : placeholder);

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const place = () => {
      const rect = button.current!.getBoundingClientRect();
      setPos({ left: rect.left, top: rect.bottom + 8, width: Math.max(rect.width, 360) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!sheet.current?.contains(target) && !button.current?.contains(target)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, pos !== null]);

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
    setPos(null);
  };
  const pick = (id: string) => {
    onChange(id);
    close();
    button.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (items[active]) pick(items[active].id);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      close();
      button.current?.focus();
    }
  };

  const host = typeof document !== "undefined" ? button.current?.closest<HTMLElement>(".pv") ?? document.body : null;

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`cmg-sel${selected ? " has" : ""}${open ? " open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        tabIndex={tabIndex}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span>{label}</span>
        <I n="chevdown" cls="sm" />
      </button>
      {open && pos && host
        ? createPortal(
            <div ref={sheet} className="cmg-sheet" style={{ left: pos.left, top: pos.top, width: pos.width }}>
              <label className="cmg-sheet-find">
                <I n="search" cls="sm" />
                <input
                  ref={input}
                  type="text"
                  value={query}
                  placeholder="Buscar campanha"
                  aria-label="Buscar campanha"
                  role="combobox"
                  aria-expanded
                  aria-controls={listId}
                  aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onKeyDown}
                />
              </label>
              <ul id={listId} role="listbox" aria-label={ariaLabel}>
                {items.length === 0 ? (
                  <li className="cmg-sheet-empty">Nenhuma campanha encontrada.</li>
                ) : (
                  items.map((item, index) => (
                    <li
                      key={item.id || "all"}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={item.id === value}
                      className={`${index === active ? "act" : ""}${item.id === value ? " sel" : ""}`}
                      onMouseEnter={() => setActive(index)}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        pick(item.id);
                      }}
                    >
                      <span>{item.title}</span>
                      {item.id === value ? <I n="check" cls="sm" /> : null}
                    </li>
                  ))
                )}
              </ul>
            </div>,
            host,
          )
        : null}
    </>
  );
}
