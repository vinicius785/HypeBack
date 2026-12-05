/**
 * Desafios mensais de Hype Points. A API ainda não tem essas rotas: enquanto isso, a lista vive só nesta aba do
 * navegador (dados de exemplo). Contrato proposto, para trocar o mock: `GET/POST /admin/hype-points/challenges`,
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

const iso = (d: Date) => d.toISOString();
const monthStart = (offset: number) => new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1);

let store: Challenge[] = [
  {
    id: "ch-1",
    title: "Envie 3 conteúdos no mês",
    description: "Envie três conteúdos de campanhas em que você participa.",
    about: "Vale para conteúdos enviados dentro do período do desafio.",
    steps: ["Entre numa campanha", "Grave o conteúdo", "Envie para aprovação"],
    icon: "video",
    metric: "content",
    target: 3,
    unit: "conteúdos",
    reward_points: 150,
    starts_at: iso(monthStart(0)),
    ends_at: iso(new Date(monthStart(1).getTime() - 1)),
    active: true,
  },
  {
    id: "ch-2",
    title: "Inscreva-se em 2 campanhas",
    description: "Candidate-se a duas campanhas no mês.",
    about: "Conta a inscrição feita pelo próprio criador.",
    steps: ["Abra a lista de campanhas", "Escolha uma", "Inscreva-se"],
    icon: "star",
    metric: "application",
    target: 2,
    unit: "inscrições",
    reward_points: 200,
    starts_at: iso(monthStart(1)),
    ends_at: iso(new Date(monthStart(2).getTime() - 1)),
    active: true,
  },
];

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
