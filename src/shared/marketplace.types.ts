/**
 * Itens do marketplace de Hype Points no Admin. O contrato com a API ainda é proposta
 * (ver `services/admin-marketplace.ts`): os nomes aqui seguem essa proposta.
 */

export type ItemKind = "digital" | "physical";
export type ItemPlan = "free" | "basic" | "pro";

export const ITEM_PLAN_LABEL: Record<ItemPlan, string> = { free: "Free", basic: "Basic", pro: "Pro" };

/** Benefícios digitais da v1: cupom e grupo exclusivo. A API entrega a ação no resgate. */
export type DigitalActionKind = "coupon" | "exclusive_group";

export const DIGITAL_ACTIONS: readonly { key: DigitalActionKind; label: string; hint: string }[] = [
  { key: "coupon", label: "Cupom", hint: "O criador recebe um código do estoque do item ao resgatar." },
  { key: "exclusive_group", label: "Grupo exclusivo", hint: "O criador entra num grupo da Comunidade ao resgatar." },
];

export interface DigitalAction {
  kind: DigitalActionKind;
  /**
   * Grupo que o resgate libera (kind = exclusive_group).
   *
   * Não há campo de código aqui: um item de cupom tem um ESTOQUE de códigos, e cada resgate consome um
   * (ver `coupons.types.ts` e `services/admin-coupons.ts`). Guardar um código só no item significaria
   * entregar o mesmo a todo mundo.
   */
  group_id: string;
}

export interface ItemDetail {
  label: string;
  value: string;
}

export interface ItemImage {
  id: string;
  /** Endereço da foto (ou prévia local enquanto a API não guarda). A 1ª da lista é a capa. */
  url: string;
}

export interface MarketItem {
  id: string;
  title: string;
  short_description: string;
  about: string;
  kind: ItemKind;
  /** Custo em Hype Points; o frete já está incluso nos produtos físicos. */
  cost_points: number;
  images: ItemImage[];
  /** `null` = ilimitado. */
  stock: number | null;
  min_plan: ItemPlan;
  featured: boolean;
  active: boolean;
  details: ItemDetail[];
  /** `null` = sem limite por criador. */
  per_creator_limit: number | null;
  /** Só nos itens digitais. */
  digital_action: DigitalAction | null;
  /** Quantos já foram resgatados (só leitura, vem da API). */
  redeemed: number;
  /**
   * Quantos códigos de cupom ainda estão disponíveis (só leitura, vem da API; só em item de cupom).
   * `undefined` = a API ainda não manda este número, e a lista não afirma nada sobre o estoque dele.
   * Sem isso, a lista mostraria "Ilimitado" para um item de cupom que não tem mais nenhum código.
   */
  coupons_available?: number;
}

export type MarketItemBody = Omit<MarketItem, "id" | "redeemed">;

export const MAX_ITEM_IMAGES = 6;
