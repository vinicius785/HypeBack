import type { AdminBadgeTone } from "@/components/admin/platform";
import type { ReportAction, ReportReason, ReportStatus, ReportTargetType } from "@/shared/community-reports.types";

/** Os sete alvos, no singular, como a pessoa os chama. */
export const TARGET_LABEL: Record<ReportTargetType, string> = {
  post: "Publicação",
  comment: "Comentário",
  live: "Live",
  live_comment: "Comentário de live",
  message: "Mensagem",
  lesson: "Aula",
  lesson_comment: "Comentário de aula",
};

/** Onde o alvo vive, para quem precisa ir olhar. Dito em palavra, não em link: nem toda tela tem endereço direto. */
export const TARGET_WHERE: Record<ReportTargetType, string> = {
  post: "Comunidade · Feed",
  comment: "Comunidade · Feed",
  live: "Comunidade",
  live_comment: "Comunidade",
  message: "Comunidade · Grupos",
  lesson: "Comunidade · Aulas",
  lesson_comment: "Comunidade · Aulas",
};

export const REASON_LABEL: Record<ReportReason, string> = {
  spam: "Spam",
  harassment: "Assédio",
  inappropriate: "Impróprio",
  violence: "Violência",
  hate: "Discurso de ódio",
};

export const STATUS_LABEL: Record<ReportStatus, string> = {
  open: "Aberta",
  actioned: "Resolvida",  // Um nome só: o botão é "Resolver", o aviso diz "resolvida", o filtro diz "Resolvidas".
  dismissed: "Dispensada",
};

/**
 * `bad` fica reservado ao atraso, que é o que exige olhar primeiro. `muted` é como o Admin inteiro pinta "acabou,
 * não há o que fazer" — pedido cancelado, atendimento fechado, workspace arquivado. `neutral`, nessa mesma lista,
 * é sempre meio do caminho e ativo, que dispensada não é.
 */
export const STATUS_TONE: Record<ReportStatus, AdminBadgeTone> = {
  open: "warn",
  actioned: "ok",
  dismissed: "muted",
};

export const ACTION_LABEL: Record<ReportAction, string> = {
  content_removed: "Conteúdo removido",
  user_warned: "Pessoa avisada",
  user_suspended: "Pessoa suspensa",
  no_violation: "Sem infração",
  other: "Outro",
};

export const STATUS_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "open", label: "Abertas" },
  { value: "actioned", label: "Resolvidas" },
  { value: "dismissed", label: "Dispensadas" },
];
