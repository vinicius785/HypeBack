/**
 * Itens do marketplace. A API ainda não tem essas rotas: enquanto isso, a lista vive só nesta aba do navegador
 * (dados de exemplo; as fotos viram prévia local e não são enviadas). Contrato proposto, para trocar o mock:
 * `GET/POST /admin/hype-points/items`, `PATCH/DELETE /admin/hype-points/items/:id`,
 * `POST /admin/hype-points/items/:id/images`, `PUT /admin/hype-points/items/:id/images/order`.
 * Para ligar na API, ponha `USE_MOCK = false` e preencha as funções.
 */
import type { MarketItem, MarketItemBody } from "@/shared/marketplace.types";

const USE_MOCK = true;

let store: MarketItem[] = [
  {
    id: "mk-1",
    title: "7 dias de plano Pro",
    short_description: "Uma semana de Pro, com tudo liberado.",
    about: "O Pro libera campanhas ilimitadas e prioridade nas inscrições. Os dias começam a contar no resgate.",
    kind: "digital",
    cost_points: 300,
    images: [],
    stock: null,
    min_plan: "free",
    featured: true,
    active: true,
    details: [{ label: "Duração", value: "7 dias" }],
    per_creator_limit: 1,
    digital_action: { kind: "coupon", group_id: "" },
    redeemed: 2,
    // Bate com o estoque de exemplo em `admin-coupons.ts`: 3 disponíveis, 2 já entregues.
    coupons_available: 3,
  },
  {
    id: "mk-2",
    title: "Camiseta Hype",
    short_description: "Camiseta preta com a marca do HypeApp.",
    about: "Algodão, tamanhos P ao GG. O frete está incluso no custo em pontos.",
    kind: "physical",
    cost_points: 1200,
    images: [],
    stock: 25,
    min_plan: "basic",
    featured: false,
    active: true,
    details: [
      { label: "Material", value: "Algodão" },
      { label: "Entrega", value: "Até 15 dias úteis" },
    ],
    per_creator_limit: 1,
    digital_action: null,
    redeemed: 7,
  },
];

const later = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 120));
const notWired = () => new Error("Rotas do marketplace ainda não ligadas.");

export async function listMarketItems(): Promise<MarketItem[]> {
  if (!USE_MOCK) throw notWired();
  return later(store);
}

export async function createMarketItem(body: MarketItemBody): Promise<MarketItem> {
  if (!USE_MOCK) throw notWired();
  const created: MarketItem = { ...body, id: `mk-${Date.now()}`, redeemed: 0 };
  store = [created, ...store];
  return later(created);
}

export async function updateMarketItem(id: string, body: MarketItemBody): Promise<MarketItem> {
  if (!USE_MOCK) throw notWired();
  store = store.map((item) => (item.id === id ? { ...body, id, redeemed: item.redeemed } : item));
  return later(store.find((item) => item.id === id) as MarketItem);
}

export async function deleteMarketItem(id: string): Promise<void> {
  if (!USE_MOCK) throw notWired();
  // A API recusa excluir item já resgatado (409 ITEM_HAS_REDEMPTIONS): a saída é desativar.
  if ((store.find((item) => item.id === id)?.redeemed ?? 0) > 0) throw new Error("Este item já foi resgatado. Desative-o em vez de excluir.");
  store = store.filter((item) => item.id !== id);
  return later(undefined);
}
