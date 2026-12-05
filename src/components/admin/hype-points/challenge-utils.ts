import { CHALLENGE_REDEEM_DAYS, CHALLENGE_REWARD_CAP, metricOf, type ChallengeBody } from "@/shared/hype-points.types";

export const dateOnly = (iso: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
export const toInput = (iso: string) => iso.slice(0, 10);

export const EMPTY_CHALLENGE: ChallengeBody = {
  title: "",
  description: "",
  about: "",
  steps: [],
  icon: "trophy",
  metric: "",
  target: 1,
  unit: "",
  reward_points: 100,
  starts_at: "",
  ends_at: "",
  active: true,
};

/**
 * Nome em português de cada ícone do cartão. A chave (`trophy`, `zap`…) é o que vai para a API e não muda; isto
 * é só o que o leitor de tela lê e o que aparece ao passar o mouse.
 */
export const CHALLENGE_ICON_LABEL: Record<string, string> = {
  trophy: "Troféu",
  star: "Estrela",
  heart: "Coração",
  zap: "Raio",
  video: "Vídeo",
  check: "Visto",
  users: "Pessoas",
};

export type ChallengeField = "title" | "description" | "metric" | "target" | "reward" | "starts_at" | "ends_at";

/** Erros do rascunho; cada passo do formulário valida os campos dele. */
export function challengeErrors(v: ChallengeBody): Partial<Record<ChallengeField, string>> {
  const e: Partial<Record<ChallengeField, string>> = {};
  if (!v.title.trim()) e.title = "Informe o título";
  if (!v.description.trim()) e.description = "Escreva uma descrição";
  if (!metricOf(v.metric)) e.metric = "Escolha o que o criador precisa fazer";
  if (!(v.target >= 1)) e.target = "A meta mínima é 1";
  if (v.reward_points < 1) e.reward = "O prêmio mínimo é 1";
  else if (v.reward_points > CHALLENGE_REWARD_CAP) e.reward = `O teto é ${CHALLENGE_REWARD_CAP} pontos por período`;
  if (!v.starts_at) e.starts_at = "Informe o início";
  if (!v.ends_at) e.ends_at = "Informe o fim";
  else if (v.starts_at && v.ends_at < v.starts_at) e.ends_at = "O fim vem depois do início";
  return e;
}

/** Último dia para resgatar: o fim do período mais os dias de resgate. */
export function redeemDeadline(endsAt: string): Date | null {
  if (!endsAt) return null;
  const end = new Date(`${endsAt.slice(0, 10)}T12:00:00`);
  end.setDate(end.getDate() + CHALLENGE_REDEEM_DAYS);
  return end;
}
