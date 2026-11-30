/**
 * Chamadas REAIS de Franquias já contratadas com a API (PR 1: vínculo e unidades). Ainda NÃO estão ligadas: o adaptador
 * (`franchise.ts`) só as usa quando `USE_REAL_LINK_AND_UNITS` estiver `true`, depois que a API entrar no ar (a migration 149 e o
 * deploy) e o interruptor `FRANCHISES_ENABLED` do servidor estiver ligado. Contrato: `docs/franquias-api.md` do repositório da API
 * (branch `feat/franquias-pr1-vinculo-unidades`). Todas as rotas usam o `workspace-id` do workspace ATUAL: o front nunca manda o id de outra marca.
 */
import { apiDelete, apiGet, apiPost } from "@/lib/http-client";

import type { BalanceMovement, CampaignConsumptionResponse, MovementsResponse } from "./balance-movements";
import type { CampaignListItem } from "./campaign";
import type { FranchiseCampaign, FranchiseCreateUnitInput, FranchiseFinancial, FranchiseLink, FranchiseUnit } from "./franchise";

/** A resposta de `GET /backoffice/franchise/link` (já sem o envelope `data`). */
interface ApiLink {
  role: "franchisor" | "unit" | null;
  status: "pending" | "active" | "revoked" | null;
  units_count?: number;
  franchisor_name?: string;
  unit_name?: string;
  /** ISO. */
  since?: string;
  can_create_units?: boolean;
}

interface ApiUnit {
  id: string;
  name: string;
  city: string;
  state: string;
  since: string;
}

/** `2026-11-30T10:00:00.000Z` → `2026-11-30` (o formato de data da tela). */
const day = (iso: string | undefined) => (iso ? iso.slice(0, 10) : undefined);

const toUnit = (u: ApiUnit): FranchiseUnit => ({ id: u.id, name: u.name, city: u.city, state: u.state, since: day(u.since) });

export async function apiGetFranchiseLink(): Promise<FranchiseLink> {
  const link = await apiGet<ApiLink>("/franchise/link");
  return {
    role: link.role ?? null,
    // Sem franquia (ou interruptor desligado) a API manda status nulo: para a tela é um vínculo sem efeito.
    status: link.status ?? "revoked",
    franchisor_name: link.franchisor_name,
    unit_name: link.unit_name,
    since: day(link.since),
    units_count: link.units_count,
    can_create_units: link.can_create_units === true,
  };
}

const PER_PAGE = 100;

/** Todas as unidades da rede: pede de 100 em 100 (o máximo da API) até vir uma página incompleta. */
export async function apiListFranchiseUnits(): Promise<FranchiseUnit[]> {
  const all: FranchiseUnit[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const rows = await apiGet<ApiUnit[]>(`/franchise/units?page=${page}&per_page=${PER_PAGE}`);
    all.push(...rows.map(toUnit));
    if (rows.length < PER_PAGE) break;
  }
  return all;
}

/** Cria a unidade: o proprietário recebe o e-mail com o código para definir a senha e entra com acesso de Marca. */
export async function apiCreateFranchiseUnit(input: FranchiseCreateUnitInput): Promise<FranchiseUnit> {
  const created = await apiPost<ApiUnit>("/franchise/units", {
    name: input.name,
    city: input.city,
    state: input.state,
    owner_email: input.owner_email,
    ...(input.owner_name ? { owner_name: input.owner_name } : {}),
  });
  return toUnit(created);
}

/** Tira a unidade da rede; a conta e o workspace dela continuam (o dono segue com acesso de Marca). */
export async function apiRemoveFranchiseUnit(unitId: string): Promise<void> {
  await apiDelete(`/franchise/units/${encodeURIComponent(unitId)}`);
}

// ---- PR 2: leitura da marca-mãe sobre UMA unidade (só GET; escrita = 403 FRANCHISE_READ_ONLY) ----

const unitPath = (unitId: string, rest: string) => `/franchise/units/${encodeURIComponent(unitId)}/${rest}`;

/** Rascunhos não existem para a marca-mãe; o resto vira "ativa" ou "finalizada" (como a lista normal de Campanhas). */
const toCampaignStatus = (s: string): FranchiseCampaign["status"] | null => {
  if (s === "active" || s === "published") return "active";
  if (s === "finished" || s === "completed") return "finished";
  return null;
};

/** Todas as campanhas da unidade, de 100 em 100. A lista normal não traz alcance, publicações nem criadores: o cartão mostra "—". */
export async function apiListFranchiseCampaigns(unitId: string): Promise<FranchiseCampaign[]> {
  const all: FranchiseCampaign[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const rows = await apiGet<CampaignListItem[]>(unitPath(unitId, `campaigns?page=${page}&per_page=${PER_PAGE}`));
    for (const c of rows) {
      const status = toCampaignStatus(c.status);
      if (!status) continue;
      all.push({ id: c.id, title: c.title, description: c.description, status, banner: c.banner, updated_at: c.updated_at });
    }
    if (rows.length < PER_PAGE) break;
  }
  return all;
}

interface ApiBalance {
  balance_cents: number;
  committed_cents: number;
  available_cents: number;
}

const MOVEMENTS_SHOWN = 20;

const movementLabel = (m: BalanceMovement) => m.related.campaign_title || m.description;

/** Saldo, comprometido, gasto em campanhas e as últimas movimentações da unidade (3 leituras em paralelo). */
export async function apiGetFranchiseFinancial(unitId: string): Promise<FranchiseFinancial> {
  const [balance, movements, consumption] = await Promise.all([
    apiGet<ApiBalance>(unitPath(unitId, "balance")),
    apiGet<MovementsResponse>(unitPath(unitId, `movements?limit=${MOVEMENTS_SHOWN}`)),
    apiGet<CampaignConsumptionResponse>(unitPath(unitId, "campaign-consumption?status=all&limit=1")),
  ]);
  return {
    balance_cents: balance.balance_cents,
    committed_cents: balance.committed_cents,
    spent_cents: consumption.totals.spent_cents,
    entries: movements.items.map((m) => ({
      id: m.id,
      label: movementLabel(m),
      kind: m.amount_cents >= 0 ? "Entrada" : "Saída",
      amount_cents: m.amount_cents,
      at: m.occurred_at,
    })),
  };
}
