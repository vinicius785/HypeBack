/** Planos (Free, Basic, Pro) no Admin: o contrato de `/backoffice/admin/plans` da API. */
export type AdminPlanAudience = "workspace" | "user";

export interface AdminPlan {
  id: number;
  audience: AdminPlanAudience;
  code: string;
  name: string;
  is_default: boolean;
  active: boolean;
  sort_order: number;
  /** Preço informativo em centavos (sem cobrança); `null` = sem preço. */
  price_cents: number | null;
  billing_period: "monthly" | "yearly" | null;
  icon_url: string | null;
  /** O que o plano faz com cada funcionalidade que o Admin configurou. */
  rules: Array<{ feature_id: number; feature_key: string; enabled: boolean; limit_value: number | null }>;
}

export interface AdminPlanFeature {
  id: number;
  key: string;
  name: string;
  description: string | null;
  audience: AdminPlanAudience;
}

/**
 * A troca que a pessoa marcou na assinatura e que ainda não valeu (PR #215 da API).
 * `change` passa a outro plano; `cancel` encerra e não tem plano futuro.
 */
export interface AdminSubjectPlanPending {
  action: "change" | "cancel";
  /** CÓDIGO do plano futuro (ex.: `basic`), não o nome; `null` em cancelamento. */
  plan: string | null;
  effective_at: string | null;
}

/** O plano de um workspace (uuid) ou de um criador (id numérico). */
export interface AdminSubjectPlan {
  enforced: boolean;
  audience: AdminPlanAudience;
  plan: { code: string; name: string } | null;
  /**
   * De onde vem o plano: `default` = ninguém concedeu nada, vale o padrão (Free);
   * `manual` = concessão do Admin, sem cobrança; `site` = assinatura paga no checkout.
   */
  source: "default" | "manual" | "site";
  /** Fim da concessão, para `manual`. Para `site` o significado ainda não está estabelecido: não mostre como se fosse. */
  ends_at: string | null;
  /**
   * O estado da assinatura paga. Concessão do Admin e plano padrão vêm com tudo nulo, de
   * propósito: cortesia não tem período pago nem troca marcada. Opcionais porque a API que
   * os trouxe pode ainda não estar no ar — ausente quer dizer "não sei", nunca "não tem".
   */
  cycle?: "monthly" | "yearly" | null;
  billing_status?: "active" | "past_due" | "canceled" | "ended" | null;
  current_period_end?: string | null;
  pending?: AdminSubjectPlanPending | null;
}

export interface AdminPlanGrantBody {
  subject_type: AdminPlanAudience;
  subject_id: string;
  plan_code: string;
  /** ISO; sem data, a concessão não tem fim. */
  ends_at?: string;
  reason: string;
}

export interface AdminPlanRevokeBody {
  subject_type: AdminPlanAudience;
  subject_id: string;
  reason: string;
}

export interface AdminPlanRuleBody {
  enabled: boolean;
  /** Limite por uso (ou por mês, conforme a funcionalidade); vazio = sem limite. */
  limit_value?: number | null;
  reason: string;
}

export interface AdminPlanAuditEntry {
  id: number;
  actor_user_id: number | null;
  action: string;
  subject_type: string | null;
  subject_id: string | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  created_at: string;
}

/** `GET /admin/plans/features/catalog`: as chaves que o código da API usa e as cadastradas fora dele. */
export interface AdminPlanFeatureCatalog {
  in_code: Array<{ key: string; audience: AdminPlanAudience; enforced_by: string | null; registered: boolean; feature_id: number | null; name: string | null; description: string | null }>;
  registered_not_in_code: Array<{ key: string; audience: AdminPlanAudience; feature_id: number; name: string }>;
}

/**
 * As vagas de um plano com número limitado de assinantes — hoje só o Founder, 100 vagas compartilhadas entre
 * o mensal e o anual. Vem de `GET /billing/founders`.
 *
 * Os três campos são nulos quando o plano NÃO tem limite. Nulo quer dizer "não há limite", e a tela esconde a
 * faixa: "0 de 0 vagas" seria uma mentira com cara de número.
 */
export interface AdminFounderSeats {
  total: number | null;
  used: number | null;
  remaining: number | null;
}
