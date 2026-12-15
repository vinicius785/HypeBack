/**
 * Denúncias da Comunidade (`backoffice/admin/community/reports`). A tabela é genérica: o mesmo registro serve a
 * publicação, comentário, live, comentário de live, mensagem, aula e comentário de aula.
 *
 * O prazo é de 24 horas — a Apple espera resposta nesse tempo —, e é por isso que a fila vem ordenada por
 * vencimento e traz `overdue` pronto do servidor.
 */

export const REPORT_TARGET_TYPES = ["post", "comment", "live", "live_comment", "message", "lesson", "lesson_comment"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = ["spam", "harassment", "inappropriate", "violence", "hate"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_ACTIONS = ["content_removed", "user_warned", "user_suspended", "no_violation", "other"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

/** Quem denunciou e quem foi denunciado, como a fila os devolve. Nulo quando a conta não existe mais. */
export interface ReportPerson {
  id: string;
  name: string;
  username: string;
}

export interface CommunityReport {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  /** O que a pessoa escreveu ao denunciar. Pode vir vazio: o app não obriga. */
  details: string | null;
  status: ReportStatus;
  /** Só depois de resolvida ou dispensada. */
  action: ReportAction | null;
  created_at: string;
  /** Quando o prazo de 24 h vence. */
  due_at: string;
  resolved_at: string | null;
  /** Calculado pelo servidor: aberta e fora do prazo. Não recalcular aqui. */
  overdue: boolean;
  reporter: ReportPerson | null;
  reported_user: ReportPerson | null;
  /**
   * Trecho do conteúdo, até 200 caracteres. Vem NULO para `lesson` e `lesson_comment` — o servidor monta a prévia
   * só para os cinco alvos antigos. Nulo também quando o conteúdo já foi removido. A tela diz isso; não inventa.
   */
  content_preview: string | null;
}

/** A paginação da fila, como o controlador a monta. `total_pages` vem pronto; o `AdminPager` calcula o seu. */
export interface CommunityReportsMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

/**
 * Aula denunciada NÃO é apagada pela fila. Aula é material do catálogo, feito pela plataforma, e some do app
 * inteiro se for excluída — diferente de remover a publicação de uma pessoa. Tirar aula do ar é na aba Conteúdos.
 */
export function reportContentCanBeRemoved(targetType: ReportTargetType): boolean {
  return targetType !== "lesson";
}
