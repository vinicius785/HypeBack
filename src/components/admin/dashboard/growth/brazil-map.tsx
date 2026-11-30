import { useState } from "react";

import { formatInt } from "@/lib/admin/format";
import { BRAZILIAN_STATES } from "@/shared/data/brazilian-states-cities";

import { BRAZIL_MAP_SIZE, BRAZIL_STATE_PATHS } from "./brazil-paths";

const STATE_NAME: Record<string, string> = Object.fromEntries(BRAZILIAN_STATES.map((state) => [state.code, state.name]));

export interface MapState {
  uf: string;
  count: number;
}

/**
 * Mapa do Brasil por estado: quanto mais criadores, mais forte a cor. Passar o mouse (ou focar com o teclado) mostra o nome,
 * a quantidade e a fatia do total; sem estado escolhido, a linha de baixo diz como usar. Estados sem dado ficam em cinza claro.
 */
export function BrazilMap({ states, total, label }: { states: readonly MapState[]; total: number; label: string }) {
  const [active, setActive] = useState<string | null>(null);
  const counts = new Map(states.map((state) => [state.uf, state.count]));
  const max = Math.max(1, ...states.map((state) => state.count));
  const activeCount = active ? (counts.get(active) ?? 0) : 0;

  return (
    <figure className="adm-gr-map">
      <svg
        viewBox={`0 0 ${BRAZIL_MAP_SIZE.width} ${BRAZIL_MAP_SIZE.height}`}
        role="group"
        aria-label={label}
        focusable="false"
        onMouseLeave={() => setActive(null)}
      >
        {Object.entries(BRAZIL_STATE_PATHS).map(([uf, path]) => {
          const count = counts.get(uf) ?? 0;
          const name = STATE_NAME[uf] ?? uf;
          return (
            <path
              key={uf}
              d={path}
              className="adm-gr-map-uf"
              data-active={active === uf ? "true" : undefined}
              style={{ "--lv": count > 0 ? 0.18 + 0.82 * Math.sqrt(count / max) : 0 } as React.CSSProperties}
              tabIndex={0}
              role="img"
              aria-label={`${name}: ${formatInt(count)} criadores`}
              onMouseEnter={() => setActive(uf)}
              onFocus={() => setActive(uf)}
              onBlur={() => setActive(null)}
            />
          );
        })}
      </svg>
      <figcaption className="adm-gr-map-info" aria-live="polite">
        {active ? (
          <>
            <b>{STATE_NAME[active] ?? active}</b>
            <span>
              {formatInt(activeCount)} criadores{total > 0 ? ` · ${((activeCount / total) * 100).toFixed(1).replace(".", ",")}%` : ""}
            </span>
          </>
        ) : (
          <span>Passe o mouse sobre um estado.</span>
        )}
      </figcaption>
    </figure>
  );
}
