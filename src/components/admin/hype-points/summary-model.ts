/**
 * O que o painel de Hype Points mostra, em declaração: os números da conferência e seus rótulos. A regra de cada
 * número NÃO está aqui — ela vem do servidor, na `definition` de cada `AdminFigure`, e aparece no "i" do cartão
 * (na ilha e na folha dela, como texto de apoio).
 *
 * Os seis números de circulação e de movimento moram na ilha (`hype-points-island.tsx`): as seções que os
 * repetiam aqui embaixo saíram, porque mostravam de novo o que a ilha já mostra.
 */
import type { AdminHypePointsSummary } from "@/shared/admin-platform.types";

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
