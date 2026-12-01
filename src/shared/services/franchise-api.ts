/**
 * Chamadas REAIS de Franquias já contratadas com a API (PR 1: vínculo e unidades). Ainda NÃO estão ligadas: o adaptador
 * (`franchise.ts`) só as usa quando `USE_REAL_LINK_AND_UNITS` estiver `true`, depois que a API entrar no ar (a migration 149 e o
 * deploy) e o interruptor `FRANCHISES_ENABLED` do servidor estiver ligado. Contrato: `docs/franquias-api.md` do repositório da API
 * (branch `feat/franquias-pr1-vinculo-unidades`). Todas as rotas usam o `workspace-id` do workspace ATUAL: o front nunca manda o id de outra marca.
 */
import { apiDelete, apiGet, apiPost } from "@/lib/http-client";

import type { BalanceMovement, CampaignConsumptionResponse, MovementsResponse } from "./balance-movements";
import type { CampaignDetail, CampaignListItem } from "./campaign";
import { mapApiPhasesToCampaignPhases } from "./dashboard";
import type { FranchiseCampaign, FranchiseCampaignDetail, FranchiseChatConversation, FranchiseChatMessage, FranchiseCreateUnitInput, FranchiseFinancial, FranchiseLink, FranchiseMember, FranchiseUnit } from "./franchise";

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

/**
 * Detalhe de UMA campanha da unidade (`GET /franchise/units/:unitId/campaigns/:campaignId`): o mesmo formato de `GET /campaigns/:id`.
 * A API ainda não entrega criadores, contratos, conteúdos nem métricas da campanha (só leitura de lista e fases), então esses blocos
 * ficam vazios e as abas mostram o estado vazio. `null` quando a campanha não é desta unidade (404).
 */
export async function apiGetFranchiseCampaignDetail(unitId: string, campaignId: string): Promise<FranchiseCampaignDetail | null> {
  let c: CampaignDetail;
  try {
    c = await apiGet<CampaignDetail>(unitPath(unitId, `campaigns/${encodeURIComponent(campaignId)}`));
  } catch (error) {
    if ((error as { status?: number }).status === 404) return null;
    throw error;
  }
  const status = toCampaignStatus(c.status ?? "");
  if (!status) return null;
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    status,
    banner: c.banner,
    updated_at: c.updated_at,
    reach: 0,
    published: 0,
    pending: 0,
    creators: 0,
    payment_method: c.payment_method,
    progress: 0,
    engagement_pct: 0,
    phases: mapApiPhasesToCampaignPhases(c.phases),
    participants: [],
    contracts: [],
    contents: [],
    contents_metrics: {},
    identified_posts: [],
    top_cities: [],
    audience_by_age: null,
  };
}

/** Equipe da unidade (só leitura): a API manda nome, e-mail, papel e desde quando, sem id nem permissões. */
export async function apiGetFranchiseTeam(unitId: string): Promise<FranchiseMember[]> {
  const rows = await apiGet<Array<{ name: string; email: string; role: FranchiseMember["role"]; since: string }>>(unitPath(unitId, "members"));
  // Sem id na resposta: o índice só serve de chave estável na lista.
  return rows.map((m, index) => ({ user_id: index + 1, name: m.name, email: m.email, role: m.role, created_at: m.since }));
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

// ---- PR 5: chat entre a marca-mãe e a unidade (uma conversa por unidade; só dono e admin, nos dois lados) ----

export type FranchiseChatSide = "franchisor" | "unit";

/** Rotas do chat: a unidade usa as próprias; a marca-mãe, as mesmas abaixo de `units/:unitId`. */
const chatPath = (side: FranchiseChatSide, conversationId: string, rest = "") =>
  side === "franchisor" ? `/franchise/units/${encodeURIComponent(conversationId)}/chat${rest}` : `/franchise/chat${rest}`;

interface ApiChatMessage {
  id: string;
  body: string;
  created_at: string;
  sender: { name: string; side: FranchiseChatSide; mine: boolean };
}

const toChatMessage = (m: ApiChatMessage): FranchiseChatMessage => ({ id: m.id, from: m.sender.side, sender_name: m.sender.name, body: m.body, created_at: m.created_at });

/** Sem a permissão `franchise_chat` (403) ou sem unidade na rede (404) a conversa some, em vez de derrubar a lista. */
const safe = async <T>(run: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await run();
  } catch {
    return fallback;
  }
};

export interface FranchiseChatContext {
  side: FranchiseChatSide;
  /** Marca-mãe: as unidades da rede (uma conversa cada). */
  units: FranchiseUnit[];
  /** Unidade: o nome da rede, que dá nome à conversa. */
  franchisorName?: string;
}

/** Uma conversa por unidade (marca-mãe) ou uma só com a rede (unidade), cada uma com as não lidas e a última mensagem. */
export async function apiGetFranchiseChatConversations(ctx: FranchiseChatContext): Promise<FranchiseChatConversation[]> {
  const rows =
    ctx.side === "franchisor"
      ? ctx.units.map((u) => ({ id: u.id, title: u.name, subtitle: `${u.city}/${u.state}` }))
      : [{ id: "rede", title: ctx.franchisorName ?? "Marca-mãe", subtitle: "Marca-mãe" }];
  return Promise.all(
    rows.map(async (row) => {
      const [unread, last] = await Promise.all([
        safe(() => apiGet<{ unread: number }>(chatPath(ctx.side, row.id, "/unread")), { unread: 0 }),
        safe(() => apiGet<ApiChatMessage[]>(chatPath(ctx.side, row.id, "?limit=1")), [] as ApiChatMessage[]),
      ]);
      const m = last[last.length - 1];
      return { ...row, unread: unread.unread, last_message: m ? { body: m.body, created_at: m.created_at, mine: m.sender.mine } : null };
    }),
  );
}

/** A última mensagem dos outros que já foi marcada como lida, por conversa: evita repetir o "lido" a cada consulta. */
const markedRead = new Map<string, string>();

/** As últimas 100 mensagens (mais antiga primeiro). Abrir a conversa marca como lidas as dos outros. */
export async function apiGetFranchiseChatMessages(side: FranchiseChatSide, conversationId: string): Promise<FranchiseChatMessage[]> {
  const list = await apiGet<ApiChatMessage[]>(chatPath(side, conversationId, "?limit=100"));
  const last = list[list.length - 1];
  const key = `${side}:${conversationId}`;
  if (last && !last.sender.mine && markedRead.get(key) !== last.id) {
    markedRead.set(key, last.id);
    void apiPost(chatPath(side, conversationId, "/read"), {}).catch(() => markedRead.delete(key));
  }
  return list.map(toChatMessage);
}

export async function apiSendFranchiseChatMessage(side: FranchiseChatSide, conversationId: string, body: string): Promise<FranchiseChatMessage> {
  const sent = await apiPost<ApiChatMessage>(chatPath(side, conversationId), { body: body.trim(), client_id: crypto.randomUUID() });
  return toChatMessage(sent);
}
