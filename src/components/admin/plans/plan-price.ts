/** Preço do plano: a API guarda centavos (inteiro); a tela mostra e edita em reais. */

export type BillingPeriod = "monthly" | "yearly";

/** `179000` → `"1.790,00"`; vazio quando não há preço. */
export function centsToBRL(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** `"1.790,00"`, `"1790"`, `"39,9"` → centavos. Vazio → `null` (sem preço). Texto inválido → `undefined`. */
export function brlToCents(text: string): number | null | undefined {
  const clean = text.trim().replace(/^R\$\s*/, "");
  if (clean === "") return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return undefined;
  return Math.round(Number(normalized) * 100);
}

const PERIOD_LABEL: Record<BillingPeriod, string> = { monthly: "mês", yearly: "ano" };

/** "R$ 39,90 / mês"; "Grátis" quando o preço é zero; "Sem preço" quando não há. */
export function priceLabel(cents: number | null | undefined, period: BillingPeriod | null | undefined): string {
  if (cents == null) return "Sem preço";
  if (cents === 0) return "Grátis";
  return `R$ ${centsToBRL(cents)} / ${PERIOD_LABEL[period ?? "monthly"]}`;
}
