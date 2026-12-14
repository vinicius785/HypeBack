/**
 * O que o painel de Hype Points mostra, em declaração: os grupos de números e seus rótulos. A regra de cada
 * número NÃO está aqui — ela vem do servidor, na `definition` de cada `AdminFigure`, e aparece no "i" do cartão.
 *
 * Duas naturezas, e a tela as mantém separadas (contrato, seção 12):
 *  - `stock`: posição de agora, de `users.hype_points`. NÃO muda quando a pessoa troca o período;
 *  - `realized`: o que aconteceu dentro do período escolhido.
 */
import type { AdminHypePointsSummary } from "@/shared/admin-platform.types";

type FigureKey = keyof AdminHypePointsSummary["figures"];

export interface HypePointsFigureSpec {
  key: FigureKey;
  label: string;
}

export interface HypePointsGroup {
  id: string;
  title: string;
  description: string;
  /** `true` quando os números do grupo dependem do período (entram em esqueleto ao trocá-lo). */
  periodic: boolean;
  figures: readonly HypePointsFigureSpec[];
}

export const HYPE_POINTS_GROUPS: readonly HypePointsGroup[] = [
  {
    id: "circulacao",
    title: "Em circulação",
    description: "Quanto existe hoje na mão das pessoas. É a posição de agora e não muda com o período escolhido.",
    periodic: false,
    figures: [
      { key: "in_circulation", label: "Total em circulação" },
      { key: "in_circulation_suspended", label: "Em contas suspensas" },
      { key: "holders", label: "Pessoas com saldo" },
    ],
  },
  {
    id: "movimento",
    title: "Movimento no período",
    description: "O que entrou e o que saiu dentro do período escolhido.",
    periodic: true,
    figures: [
      { key: "issued", label: "Emitidos" },
      { key: "spent", label: "Gastos" },
      { key: "reversed", label: "Estornados" },
    ],
  },
];

type ReconciliationKey = keyof AdminHypePointsSummary["reconciliation"];

/** Os mesmos três números de fluxo, sem janela de período. Não fecham com o total em circulação, de propósito. */
export const HYPE_POINTS_RECONCILIATION: readonly { key: ReconciliationKey; label: string }[] = [
  { key: "issued_all_time", label: "Emitidos desde o início" },
  { key: "spent_all_time", label: "Gastos desde o início" },
  { key: "reversed_all_time", label: "Estornados desde o início" },
];

/**
 * Por que a conferência não fecha. O "i" de cada número traz a regra que o servidor manda; esta frase diz, na
 * própria seção, que a diferença é esperada — para ninguém ler o painel como se houvesse ponto sumindo.
 */
export const HYPE_POINTS_RECONCILIATION_NOTE =
  "Estes três não fecham com o total em circulação, e a diferença não é, por si só, um vazamento. O “i” de cada número diz o que entra em cada conta.";
