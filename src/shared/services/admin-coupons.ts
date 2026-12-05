/**
 * Estoque de códigos de cupom por item. A API ainda não tem essas rotas (MP-2): enquanto isso, o estoque vive só
 * nesta aba do navegador (dados de exemplo). Contrato proposto, para trocar o mock:
 *
 * - `GET /admin/hype-points/items/:itemId/coupons?status=&page=&per_page=` → `{ data, meta }`, com `meta.available`
 *   e `meta.used` contando o item inteiro (a tela mostra os dois números, e não dá para somá-los a partir da página);
 * - `POST /admin/hype-points/items/:itemId/coupons` com `{ codes: string[] }` → `{ added, duplicated }`. Repetido
 *   não é erro: a API ignora e devolve a lista em `duplicated`, para a tela dizer quantos ficaram de fora;
 * - `DELETE /admin/hype-points/items/:itemId/coupons/:couponId` — recusa um código já usado (409
 *   `COUPON_ALREADY_USED`), porque ele é o comprovante do que o criador recebeu.
 *
 * O que a API precisa garantir, e a tela não resolve:
 * 1. o código só aparece para quem pode administrar o marketplace, e nunca em relatório ou registro de auditoria:
 *    quem lê um código pode usá-lo;
 * 2. o resgate consome UM código disponível, de forma atômica — dois criadores resgatando ao mesmo tempo não podem
 *    receber o mesmo código;
 * 3. quando o estoque de códigos zera, o item não pode ser resgatado, mesmo que `stock` diga outra coisa;
 * 4. a importação leva `Idempotency-Key`, para um envio repetido não dobrar o estoque.
 *
 * Dois pontos a combinar com a API, ainda:
 * - item de cupom ignora `digital_action.group_id` (ele é do `exclusive_group`); o que o resgate entrega é um
 *   código deste estoque;
 * - a lista de itens precisa trazer `coupons_available` em item de cupom, senão a tela não sabe dizer se o
 *   item ainda tem código — o campo `stock` do item não vale para ele.
 *
 * Para ligar na API, ponha `USE_MOCK = false` e preencha as funções.
 */
import type { CouponCode, CouponImportResult, CouponListParams, CouponListResult } from "@/shared/coupons.types";

const USE_MOCK = true;

const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();

/** Estoque por item. A chave é o id do item. */
const store = new Map<string, CouponCode[]>([
  [
    "mk-1",
    [
      { id: "cp-1", code: "PRO7DIAS-A1B2", status: "used", used_at: daysAgo(3), used_by: { id: "cr-1", name: "Amanda Ramos" } },
      { id: "cp-2", code: "PRO7DIAS-C3D4", status: "used", used_at: daysAgo(1), used_by: { id: "cr-2", name: "Milena Melo" } },
      { id: "cp-3", code: "PRO7DIAS-E5F6", status: "available", used_at: null, used_by: null },
      { id: "cp-4", code: "PRO7DIAS-G7H8", status: "available", used_at: null, used_by: null },
      { id: "cp-5", code: "PRO7DIAS-J9K0", status: "available", used_at: null, used_by: null },
    ],
  ],
]);

const later = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 120));
const notWired = () => new Error("Rotas dos códigos de cupom ainda não ligadas.");

export async function listCoupons(params: CouponListParams): Promise<CouponListResult> {
  if (!USE_MOCK) throw notWired();
  const all = store.get(params.item_id) ?? [];
  const filtered = params.status && params.status !== "all" ? all.filter((c) => c.status === params.status) : all;
  const from = (params.page - 1) * params.per_page;
  return later({
    data: filtered.slice(from, from + params.per_page),
    meta: {
      page: params.page,
      per_page: params.per_page,
      total: filtered.length,
      available: all.filter((c) => c.status === "available").length,
      used: all.filter((c) => c.status === "used").length,
    },
  });
}

export async function importCoupons(itemId: string, codes: string[]): Promise<CouponImportResult> {
  if (!USE_MOCK) throw notWired();
  const all = store.get(itemId) ?? [];
  const existing = new Set(all.map((c) => c.code));
  const duplicated = codes.filter((code) => existing.has(code));
  const fresh = codes.filter((code) => !existing.has(code));
  store.set(itemId, [
    ...fresh.map((code, index) => ({ id: `cp-${Date.now()}-${index}`, code, status: "available" as const, used_at: null, used_by: null })),
    ...all,
  ]);
  return later({ added: fresh.length, duplicated });
}

export async function deleteCoupon(itemId: string, couponId: string): Promise<void> {
  if (!USE_MOCK) throw notWired();
  const all = store.get(itemId) ?? [];
  // A API recusa apagar um código já entregue: ele é o comprovante do que o criador recebeu.
  if (all.find((c) => c.id === couponId)?.status === "used") throw new Error("Este código já foi entregue a um criador e não pode ser excluído.");
  store.set(itemId, all.filter((c) => c.id !== couponId));
  return later(undefined);
}
