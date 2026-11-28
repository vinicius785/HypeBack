import type { ReactNode } from "react";

import "@/styles/admin-security.css";

/**
 * Triagem em duas colunas: a lista compacta à esquerda e o detalhe do item escolhido à direita (fixo na tela enquanto a lista
 * rola). Em tela estreita só uma coluna aparece de cada vez: `detailOpen` troca a lista pelo detalhe (e o detalhe traz o "Voltar").
 */
export function TriageLayout({ list, detail, detailOpen }: { list: ReactNode; detail: ReactNode; detailOpen: boolean }) {
  return (
    <div className="adm-tri" data-detail={detailOpen ? "open" : undefined}>
      <div className="adm-tri-list">{list}</div>
      <div className="adm-tri-detail">{detail}</div>
    </div>
  );
}

/** Urgência em palavras de gente (a API manda `high`, `medium` e `low`). */
export const URGENCY_LABEL: Record<string, string> = { high: "Urgente", medium: "Atenção", low: "Baixa prioridade" };

/** Hora no fuso de São Paulo, "23:02". */
export function timeOfDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(date);
}
