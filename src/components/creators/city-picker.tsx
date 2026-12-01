import { useEffect, useId, useState } from "react";

import { I } from "@/components/prototype/ui";
import { searchCities, searchPlaces, type CityPlace } from "@/lib/city-search";

/**
 * Campo de busca de cidade com sugestões; escolher uma devolve o ponto central e o raio sugerido.
 * Com `mode="place"` busca endereço (rua, bairro, CEP, ponto de referência) em vez de cidade.
 */
export function CityPicker({ onPick, mode = "city", placeholder }: { onPick: (city: CityPlace) => void; mode?: "city" | "place"; placeholder?: string }) {
  const search = mode === "place" ? searchPlaces : searchCities;
  const noun = mode === "place" ? "endereços" : "cidades";
  const [text, setText] = useState("");
  const [results, setResults] = useState<CityPlace[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "empty" | "error">("idle");
  const listId = useId();

  useEffect(() => {
    const q = text.trim();
    if (q.length < 3) {
      setResults([]);
      setState("idle");
      return;
    }
    setState("loading");
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      search(q, ctrl.signal)
        .then((r) => {
          setResults(r);
          setState(r.length === 0 ? "empty" : "idle");
        })
        .catch((e: unknown) => {
          if ((e as { name?: string })?.name === "AbortError") return;
          setResults([]);
          setState("error");
        });
    }, 450);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [text, search]);

  return (
    <div className="cf-city">
      <label className="cf-ci">
        <I n="search" cls="sm" />
        <span className="sr-only">{mode === "place" ? "Buscar endereço" : "Buscar cidade"}</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder ?? (mode === "place" ? "Buscar cidade, bairro, rua ou CEP (ex.: Vila Mariana, São Paulo)" : "Buscar cidade (ex.: Ribeirão Preto)")}
          autoComplete="off"
          aria-controls={listId}
        />
      </label>
      <ul id={listId} className="cf-cl" aria-label={mode === "place" ? "Endereços encontrados" : "Cidades encontradas"}>
        {results.map((c) => (
          <li key={c.label}>
            <button
              type="button"
              onClick={() => {
                onPick(c);
                // No mapa o campo fica sempre à vista: depois de escolher, o resultado é o filtro ativo e a lista sai de cima do mapa.
                if (mode === "place") setText("");
              }}
            >
              <I n="locate" cls="sm" />
              {c.label}
            </button>
          </li>
        ))}
      </ul>
      {state === "loading" ? <small role="status">Buscando…</small> : null}
      {state === "empty" ? <small role="status">{mode === "place" ? "Nenhum endereço encontrado." : "Nenhuma cidade encontrada."}</small> : null}
      {state === "error" ? (
        <small className="cf-err" role="alert">
          Não foi possível buscar {noun} agora. Tente de novo.
        </small>
      ) : null}
    </div>
  );
}
