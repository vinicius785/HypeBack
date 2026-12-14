/**
 * Parâmetros da URL do resumo de Hype Points (`/admin/hype-points?from=…&to=…&page=2&search=ana`).
 *
 * Duas coisas moram na URL e são independentes: o período (`from`/`to`, dias de São Paulo, como no Financeiro e
 * nas Atividades) e o estado da lista "Quem tem mais" (`page`, `per_page`, `search`). A barra de endereço é
 * entrada de usuário: tudo é revalidado e o que não vale é descartado.
 *
 * `sort_by` e `order` não existem aqui: a lista é sempre do maior saldo para o menor (o padrão do contrato) e a
 * tela não oferece outra ordem.
 */
import { isCivilDate } from "@/components/admin/financial/financial-period";
import { createAdminListSearchValidator, type AdminListSearch } from "@/lib/admin/list-query";

export type HypePointsSearch = AdminListSearch & {
  from?: string;
  to?: string;
};

const listValidator = createAdminListSearchValidator();

function text(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

/** `validateSearch` da rota: só o que é válido e diferente do padrão. */
export function validateHypePointsSearch(raw: Record<string, unknown>): HypePointsSearch {
  const out: HypePointsSearch = { ...listValidator(raw) };
  delete out.sort_by;
  delete out.order;
  const from = text(raw.from);
  const to = text(raw.to);
  if (isCivilDate(from)) out.from = from;
  if (isCivilDate(to)) out.to = to;
  return out;
}
