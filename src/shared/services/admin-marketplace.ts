/**
 * Itens do marketplace. A API ainda não tem essas rotas: enquanto isso a lista nasce VAZIA e o que for criado vive
 * só na memória desta aba, some ao recarregar e não chega a lugar nenhum (as fotos viram prévia local e não são
 * enviadas). Sem dados de exemplo de propósito: isto está no ar. Contrato proposto, para trocar o mock:
 * `GET/POST /admin/hype-points/items`, `PATCH/DELETE /admin/hype-points/items/:id`,
 * `POST /admin/hype-points/items/:id/images`, `PUT /admin/hype-points/items/:id/images/order`.
 * Para ligar na API, ponha `USE_MOCK = false` e preencha as funções.
 */
import type { MarketItem, MarketItemBody } from "@/shared/marketplace.types";

const USE_MOCK = true;

let store: MarketItem[] = [];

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
