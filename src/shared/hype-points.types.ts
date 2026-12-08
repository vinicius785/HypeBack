/**
 * Hype Points no Admin: desafios mensais criados pela equipe. O contrato com a API ainda é proposta
 * (ver `services/admin-challenges.ts`): os nomes aqui seguem essa proposta.
 */

/** Teto de pontos que um desafio paga por período. */
export const CHALLENGE_REWARD_CAP = 200;

/** Dias que o criador tem, depois do fim do período, para resgatar o prêmio; depois vira "expirado". */
export const CHALLENGE_REDEEM_DAYS = 3;

export type ChallengeStatus = "scheduled" | "live" | "redeem" | "ended" | "inactive";

export interface Challenge {
  id: string;
  title: string;
  description: string;
  about: string;
  steps: string[];
  icon: string;
  metric: string;
  target: number;
  unit: string;
  reward_points: number;
  starts_at: string;
  ends_at: string;
  active: boolean;
}

export type ChallengeBody = Omit<Challenge, "id">;

/**
 * O que um desafio pode medir. São as ações do criador que a plataforma já registra (as mesmas do painel de
 * Crescimento do Admin: `GrowthEngagementAction`). Ficou de fora "saque": premiar saque não faz sentido.
 * A contagem POR CRIADOR dentro do período é o que a API ainda precisa confirmar.
 */
export interface ChallengeMetric {
  key: string;
  label: string;
  /** O que conta, em uma frase. */
  hint: string;
  /** Plural da unidade ("3 conteúdos"). */
  unit: string;
}

export const CHALLENGE_METRICS: readonly ChallengeMetric[] = [
  { key: "content", label: "Enviar conteúdo", hint: "Conta cada conteúdo que o criador envia numa campanha.", unit: "conteúdos" },
  { key: "script", label: "Enviar roteiro", hint: "Conta cada roteiro que o criador envia para aprovação.", unit: "roteiros" },
  { key: "application", label: "Inscrever-se em campanha", hint: "Conta cada inscrição do próprio criador em uma campanha.", unit: "inscrições" },
  { key: "post", label: "Publicar na Comunidade", hint: "Conta cada publicação do criador num grupo.", unit: "publicações" },
  { key: "comment", label: "Comentar na Comunidade", hint: "Conta cada comentário do criador.", unit: "comentários" },
  { key: "like", label: "Curtir na Comunidade", hint: "Conta cada curtida do criador.", unit: "curtidas" },
  { key: "group", label: "Entrar em grupo", hint: "Conta cada grupo em que o criador entra.", unit: "grupos" },
  { key: "live", label: "Participar de live", hint: "Conta cada live em que o criador entra.", unit: "lives" },
  { key: "course", label: "Assistir aula", hint: "Conta cada aula assistida.", unit: "aulas" },
  { key: "check_in", label: "Fazer check-in", hint: "Conta cada check-in diário.", unit: "check-ins" },
  { key: "referral", label: "Indicar criador", hint: "Conta cada indicação feita pelo criador.", unit: "indicações" },
  { key: "app_open", label: "Abrir o app", hint: "Conta cada vez que o criador abre o app.", unit: "aberturas" },
  { key: "chat", label: "Mandar mensagem no chat", hint: "Conta cada mensagem do criador no chat.", unit: "mensagens" },
];

export const CHALLENGE_ICONS = ["trophy", "star", "heart", "zap", "video", "check", "users"] as const;

export const metricOf = (key: string): ChallengeMetric | undefined => CHALLENGE_METRICS.find((m) => m.key === key);
