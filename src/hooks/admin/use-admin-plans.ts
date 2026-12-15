/**
 * Planos no Admin: ler o plano de uma marca ou de um criador, listar os planos e conceder ou encerrar uma concessão
 * (`/admin/plans/*`). A concessão é manual, sem cobrança; encerrar volta ao plano padrão (Free).
 */
import { useQuery } from "@tanstack/react-query";

import { newIdempotencyKey, adminDelete, adminDeleteWithBody, adminGet, adminPostForm, adminList, adminPatch, adminPost, adminPut } from "@/lib/admin/admin-client";
import type { AdminFounderSeats, AdminPlanFeatureCatalog, AdminPlanAuditEntry, AdminPlanRuleBody, AdminPlan, AdminPlanAudience, AdminPlanFeature, AdminPlanGrantBody, AdminPlanRevokeBody, AdminSubjectPlan } from "@/shared/admin-plans.types";

import { adminKeys } from "./admin-query-keys";
import { adminRetry } from "./use-admin-queries";
import { useAdminMutation } from "./use-admin-mutation";

export const PLANS_RESOURCE = "plans";

const subjectKey = (type: AdminPlanAudience, id: string) => adminKeys.of(PLANS_RESOURCE, "subject", type, id);

export function useAdminSubjectPlan(type: AdminPlanAudience, id: string) {
  return useQuery({
    queryKey: subjectKey(type, id),
    queryFn: ({ signal }) => adminGet<AdminSubjectPlan>("/admin/plans/subject", { subject_type: type, subject_id: id }, { signal }),
    retry: adminRetry,
    refetchOnWindowFocus: false,
  });
}

/**
 * As vagas do Founder. A rota é nova: enquanto a API não a publicar, a consulta falha e a tela esconde a faixa,
 * em vez de mostrar número nenhum inventado. Por isso NÃO repete a tentativa — uma rota que não existe não passa
 * a existir na segunda tentativa, e o Dashboard não deve gastar três pedidos por carregamento com isso.
 */
export function useAdminFounderSeats() {
  return useQuery({
    queryKey: adminKeys.of(PLANS_RESOURCE, "founder-seats"),
    queryFn: ({ signal }) => adminGet<AdminFounderSeats>("/billing/founders", undefined, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** Os planos ativos do público (marca ou criador), na ordem do Admin. */
export function useAdminPlans(audience: AdminPlanAudience, enabled = true) {
  return useQuery({
    queryKey: adminKeys.of(PLANS_RESOURCE, "list", audience),
    queryFn: async ({ signal }) => {
      const rows = await adminGet<AdminPlan[]>("/admin/plans", { audience }, { signal });
      return rows.filter((p) => p.active).sort((a, b) => a.sort_order - b.sort_order);
    },
    retry: adminRetry,
    refetchOnWindowFocus: false,
    enabled,
  });
}

/** As funcionalidades cadastradas (nome que a pessoa lê, no lugar da chave do código). */
export function useAdminPlanFeatures(audience: AdminPlanAudience, enabled = true) {
  return useQuery({
    queryKey: adminKeys.of(PLANS_RESOURCE, "features", audience),
    queryFn: async ({ signal }) => (await adminGet<AdminPlanFeature[]>("/admin/plans/features", undefined, { signal })).filter((f) => f.audience === audience),
    retry: adminRetry,
    refetchOnWindowFocus: false,
    enabled,
  });
}

export function useGrantPlan(type: AdminPlanAudience, id: string) {
  return useAdminMutation<unknown, Omit<AdminPlanGrantBody, "subject_type" | "subject_id">>({
    mutationFn: (body, idempotencyKey) => adminPost("/admin/plans/grant", { ...body, subject_type: type, subject_id: id }, { idempotencyKey }),
    invalidate: [subjectKey(type, id), adminKeys.of("activity"), adminKeys.of("audit")],
  });
}

export function useRevokePlan(type: AdminPlanAudience, id: string) {
  return useAdminMutation<unknown, Pick<AdminPlanRevokeBody, "reason">>({
    mutationFn: (body, idempotencyKey) => adminPost("/admin/plans/revoke", { ...body, subject_type: type, subject_id: id }, { idempotencyKey }),
    invalidate: [subjectKey(type, id), adminKeys.of("activity"), adminKeys.of("audit")],
  });
}

/** Todos os planos do público, inclusive os desativados (a tela de gestão mostra os dois). */
export function useAdminPlansAll(audience: AdminPlanAudience) {
  return useQuery({
    queryKey: adminKeys.of(PLANS_RESOURCE, "all", audience),
    queryFn: async ({ signal }) => (await adminGet<AdminPlan[]>("/admin/plans", { audience }, { signal })).sort((a, b) => a.sort_order - b.sort_order),
    retry: adminRetry,
    refetchOnWindowFocus: false,
  });
}

const CATALOG = [adminKeys.of(PLANS_RESOURCE)] as const;

export function useCreatePlan() {
  return useAdminMutation<AdminPlan, { audience: AdminPlanAudience; code: string; name: string; sort_order?: number; price_cents?: number | null; billing_period?: "monthly" | "yearly" | null }>({
    mutationFn: (body, key) => adminPost<AdminPlan>("/admin/plans", body, { idempotencyKey: key }),
    invalidate: CATALOG,
  });
}

export function useUpdatePlan(planId: number) {
  return useAdminMutation<AdminPlan, { name?: string; code?: string; active?: boolean; sort_order?: number; price_cents?: number | null; billing_period?: "monthly" | "yearly" | null }>({
    mutationFn: (body, key) => adminPatch<AdminPlan>(`/admin/plans/${planId}`, body, { idempotencyKey: key }),
    invalidate: CATALOG,
  });
}

export function useCreateFeature() {
  return useAdminMutation<AdminPlanFeature, { key: string; name: string; description?: string; audience: AdminPlanAudience }>({
    mutationFn: (body, key) => adminPost<AdminPlanFeature>("/admin/plans/features", body, { idempotencyKey: key }),
    invalidate: CATALOG,
  });
}

export function useUpdateFeature(featureId: number) {
  return useAdminMutation<AdminPlanFeature, { name?: string; description?: string }>({
    mutationFn: (body, key) => adminPatch<AdminPlanFeature>(`/admin/plans/features/${featureId}`, body, { idempotencyKey: key }),
    invalidate: CATALOG,
  });
}

export function useSetPlanRule() {
  return useAdminMutation<unknown, { planId: number; featureId: number } & AdminPlanRuleBody>({
    mutationFn: ({ planId, featureId, ...body }, key) => adminPut(`/admin/plans/${planId}/features/${featureId}`, body, { idempotencyKey: key }),
    invalidate: [...CATALOG, adminKeys.of("audit")],
  });
}

export function useDeletePlanRule() {
  return useAdminMutation<unknown, { planId: number; featureId: number; reason: string }>({
    mutationFn: ({ planId, featureId, reason }, key) => adminDeleteWithBody(`/admin/plans/${planId}/features/${featureId}`, { reason }, { idempotencyKey: key }),
    invalidate: [...CATALOG, adminKeys.of("audit")],
  });
}

export function useAdminPlansAudit(page: number) {
  return useQuery({
    queryKey: adminKeys.of(PLANS_RESOURCE, "audit", page),
    queryFn: ({ signal }) => adminList<AdminPlanAuditEntry>("/admin/plans/audit", { page, per_page: 20 }, { signal }),
    retry: adminRetry,
    refetchOnWindowFocus: false,
  });
}

/** Envia o ícone/selo do plano (JPEG, PNG ou WebP até 5 MB). Troca o anterior. */
export function uploadPlanIcon(planId: number, file: File): Promise<{ id: number; icon_url: string }> {
  const form = new FormData();
  form.append("image", file);
  return adminPostForm(`/admin/plans/${planId}/icon`, form, { idempotencyKey: newIdempotencyKey() });
}

export function removePlanIcon(planId: number): Promise<unknown> {
  return adminDelete(`/admin/plans/${planId}/icon`);
}

/** Depois de mexer no ícone fora de uma mutação: atualiza as listas de planos. */
export const PLANS_CATALOG_KEY = [adminKeys.of(PLANS_RESOURCE)] as const;

/** O catálogo das chaves que o código da API usa (para cadastrar a funcionalidade só dando nome e descrição). */
export function useAdminFeatureCatalog() {
  return useQuery({
    queryKey: adminKeys.of(PLANS_RESOURCE, "catalog"),
    queryFn: ({ signal }) => adminGet<AdminPlanFeatureCatalog>("/admin/plans/features/catalog", undefined, { signal }),
    retry: adminRetry,
    refetchOnWindowFocus: false,
  });
}
