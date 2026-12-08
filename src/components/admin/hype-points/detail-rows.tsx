import { useState } from "react";

import { I } from "@/components/prototype/ui";
import type { ItemDetail, ItemKind } from "@/shared/marketplace.types";

/** Exemplo de valor por rótulo: aparece em cinza, para ninguém achar que já é um valor preenchido. */
const EXAMPLES: Record<string, string> = {
  material: "Ex.: Algodão",
  tamanhos: "Ex.: P, M, G e GG",
  cores: "Ex.: Preto e branco",
  entrega: "Ex.: Até 15 dias úteis",
  garantia: "Ex.: 30 dias",
  duração: "Ex.: 7 dias",
  "como usar": "Ex.: Resgate e use no app",
  validade: "Ex.: 30 dias após o resgate",
  regras: "Ex.: Um resgate por criador",
};
const exampleFor = (label: string) => EXAMPLES[label.trim().toLowerCase()] ?? "Ex.: o texto que o criador vai ler";

const SUGGESTIONS: Record<ItemKind, string[]> = {
  physical: ["Material", "Tamanhos", "Cores", "Entrega", "Garantia"],
  digital: ["Duração", "Como usar", "Validade", "Regras"],
};

/** Ficha técnica do item: linhas de rótulo e valor num cartão só, com sugestões prontas para começar. */
export function DetailRows({ rows, kind, onChange }: { rows: ItemDetail[]; kind: ItemKind; onChange: (rows: ItemDetail[]) => void }) {
  const [focusIdx, setFocusIdx] = useState<number | null>(null);
  const used = new Set(rows.map((r) => r.label.trim().toLowerCase()));
  const suggestions = SUGGESTIONS[kind].filter((s) => !used.has(s.toLowerCase()));

  const add = (label = "") => {
    setFocusIdx(rows.length);
    onChange([...rows, { label, value: "" }]);
  };
  const set = (i: number, part: keyof ItemDetail, value: string) => onChange(rows.map((r, k) => (k === i ? { ...r, [part]: value } : r)));

  return (
    <div className="adm-hp-spec">
      {rows.length === 0 ? (
        <div className="adm-hp-spec-empty">
          <I n="tag" />
          <b>Nenhum detalhe ainda</b>
          <small>Use uma sugestão abaixo para começar.</small>
        </div>
      ) : (
        <>
          <div className="adm-hp-spec-h" aria-hidden="true">
            <span>Rótulo</span>
            <span>Valor</span>
          </div>
          <ul>
          {rows.map((r, i) => (
            <li key={i}>
              <input aria-label={`Rótulo ${i + 1}`} placeholder="Ex.: Material" value={r.label} maxLength={40} autoFocus={focusIdx === i && !r.label} onChange={(e) => set(i, "label", e.target.value)} />
              <input aria-label={`Valor ${i + 1}`} placeholder={exampleFor(r.label)} value={r.value} maxLength={80} autoFocus={focusIdx === i && !!r.label} onChange={(e) => set(i, "value", e.target.value)} />
              <button type="button" aria-label={`Remover o detalhe ${i + 1}`} onClick={() => onChange(rows.filter((_, k) => k !== i))}>
                <I n="x" cls="sm" />
              </button>
            </li>
          ))}
          </ul>
        </>
      )}
      <div className="adm-hp-spec-add" role="group" aria-label="Adicionar detalhe">
        <span>Adicionar</span>
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => add(s)}>
            {s}
          </button>
        ))}
        <button type="button" onClick={() => add()}>
          Outro…
        </button>
      </div>
    </div>
  );
}
