/**
 * Desafios mensais de Hype Points. A API ainda não tem essas rotas: enquanto isso a lista nasce VAZIA e o que for
 * criado vive só na memória desta aba, some ao recarregar e não chega a lugar nenhum. Não há dados de exemplo de
 * propósito: isto está no ar, e desafio inventado na tela do Admin é indistinguível de desafio real. Contrato proposto, para trocar o mock: `GET/POST /admin/hype-points/challenges`,
 * `PATCH/DELETE /admin/hype-points/challenges/:id`. Para ligar na API, ponha `USE_MOCK = false` e preencha as funções.
 */
import {
  CHALLENGE_REDEEM_DAYS,
  type Challenge,
  type ChallengeBody,
  type ChallengeStatus,
} from "@/shared/hype-points.types";

const USE_MOCK = true;
const DAY = 24 * 60 * 60 * 1000;


let store: Challenge[] = [];

const later = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 120));

export async function listChallenges(): Promise<Challenge[]> {
  if (!USE_MOCK) throw new Error("Rotas de desafios ainda não ligadas.");
  return later(store);
}

export async function createChallenge(body: ChallengeBody): Promise<Challenge> {
  if (!USE_MOCK) throw new Error("Rotas de desafios ainda não ligadas.");
  const created: Challenge = { ...body, id: `ch-${Date.now()}` };
  store = [created, ...store];
  return later(created);
}

export async function updateChallenge(id: string, body: ChallengeBody): Promise<Challenge> {
  if (!USE_MOCK) throw new Error("Rotas de desafios ainda não ligadas.");
  store = store.map((c) => (c.id === id ? { ...body, id } : c));
  return later(store.find((c) => c.id === id) as Challenge);
}

export async function deleteChallenge(id: string): Promise<void> {
  if (!USE_MOCK) throw new Error("Rotas de desafios ainda não ligadas.");
  store = store.filter((c) => c.id !== id);
  return later(undefined);
}

/** Estado pelo calendário: agendado, no ar, em período de resgate (3 dias), encerrado, ou desativado. */
export function challengeStatus(c: Pick<Challenge, "starts_at" | "ends_at" | "active">, now = Date.now()): ChallengeStatus {
  if (!c.active) return "inactive";
  const start = Date.parse(c.starts_at);
  const end = Date.parse(c.ends_at);
  if (now < start) return "scheduled";
  if (now <= end) return "live";
  if (now <= end + CHALLENGE_REDEEM_DAYS * DAY) return "redeem";
  return "ended";
}
