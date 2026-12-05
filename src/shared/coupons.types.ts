/**
 * Estoque de códigos de cupom de um item do marketplace. Cada resgate consome um código disponível, então o item
 * não guarda mais um código só: guarda uma pilha deles.
 *
 * O contrato com a API ainda é proposta (ver `services/admin-coupons.ts`): os nomes aqui seguem essa proposta.
 */

export type CouponStatus = "available" | "used";

export interface CouponCode {
  id: string;
  code: string;
  status: CouponStatus;
  /** Quando foi entregue a um criador; `null` enquanto está disponível. */
  used_at: string | null;
  /** Quem resgatou; `null` enquanto está disponível. */
  used_by: { id: string; name: string } | null;
}

export interface CouponListParams {
  item_id: string;
  status?: CouponStatus | "all";
  page: number;
  per_page: number;
}

export interface CouponListResult {
  data: CouponCode[];
  /** `available` e `used` contam o item inteiro, não a página. */
  meta: { page: number; per_page: number; total: number; available: number; used: number };
}

export interface CouponImportResult {
  /** Quantos códigos novos entraram. */
  added: number;
  /** Os que já existiam no item e foram ignorados. */
  duplicated: string[];
}

/** Quantos códigos entram de uma vez. */
export const COUPON_IMPORT_MAX = 500;

/**
 * Lê os códigos que a pessoa colou: um por linha, ou separados por vírgula, ponto e vírgula ou tabulação (o que
 * vem de planilha). Tira os espaços das pontas e os vazios, e não repete — a ordem em que ela colou é mantida.
 *
 * **A caixa é preservada de propósito.** O código é o segredo que a marca mandou e pode diferenciar maiúscula de
 * minúscula: subir tudo para maiúscula trocaria o código em silêncio. Por isso dois códigos que só diferem na
 * caixa contam como dois.
 */
export function readCouponList(raw: string): { codes: string[]; repeated: number } {
  const seen = new Set<string>();
  const codes: string[] = [];
  let repeated = 0;
  for (const piece of raw.split(/[\n\r\t,;]+/)) {
    const code = piece.trim();
    if (!code) continue;
    if (seen.has(code)) {
      repeated += 1;
      continue;
    }
    seen.add(code);
    codes.push(code);
  }
  return { codes, repeated };
}
