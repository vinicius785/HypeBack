/** Como o estoque de códigos escreve o status de um código. */
import type { AdminBadgeTone } from "@/components/admin/platform";
import { formatInt } from "@/lib/admin/format";
import type { CouponStatus } from "@/shared/coupons.types";

export const COUPON_STATUS_LABEL: Record<CouponStatus, string> = {
  available: "Disponível",
  used: "Usado",
};

/** O plural é escrito, não montado: "disponível" não vira "disponívels". */
export const COUPON_STATUS_PLURAL: Record<CouponStatus, string> = {
  available: "Disponíveis",
  used: "Usados",
};

export const COUPON_STATUS_TONE: Record<CouponStatus, AdminBadgeTone> = {
  available: "ok",
  used: "muted",
};

/** Opções do filtro, na ordem em que o código anda. */
export const COUPON_FILTER_OPTIONS = [
  { value: "all", label: "Todos" },
  { value: "available", label: COUPON_STATUS_PLURAL.available },
  { value: "used", label: COUPON_STATUS_PLURAL.used },
];

/** "1 disponível", "3 disponíveis" — o contador do estoque concorda com o número. */
export function couponCount(n: number, status: CouponStatus): string {
  const word = n === 1 ? COUPON_STATUS_LABEL[status] : COUPON_STATUS_PLURAL[status];
  return `${formatInt(n)} ${word.toLowerCase()}`;
}

/**
 * O código só aparece sob clique, e escondido não mostra pedaço nenhum (decisão de 04/12). Deixar os últimos
 * caracteres à mostra não esconderia nada num lote como `PRO7DIAS-A1B2` / `PRO7DIAS-C3D4`: o começo é o nome do
 * item e o fim é justamente a parte que muda.
 */
export const COUPON_MASK = "••••••••";

/**
 * Escondidos, os códigos ficam iguais uns aos outros: o que diz de qual se trata é a posição na lista.
 * Ela conta a lista inteira, não a página — e vale para a consulta como ela está, filtro incluído.
 */
export function couponLine(position: number): string {
  return `linha ${position}`;
}
