/**
 * Caixa única marca ↔ criador: as conversas de TODAS as campanhas do workspace, por última mensagem.
 * Contrato: docs/comunicacao-interna-caixa-api.md da API (`GET /backoffice/campaign-inbox` e `/campaign-inbox/unread`).
 * Não cria conversa: abrir e responder usa as rotas do chat da campanha que já existem.
 */
import type { Conversation } from "@/components/creators-chat/creators-conversations";
import { getApiUrl, getAuthToken, getWorkspaceId } from "@/lib/utils/api";
import { buildApiError } from "@/lib/workspace-state/api-error";

export interface CampaignInboxItem {
  campaign_user_id: number;
  campaign: { id: string; title: string };
  creator: { id: number; name: string; username: string | null; avatar: string | null };
  last_message: {
    id: string;
    body: string;
    has_attachments: boolean;
    sender_id: number;
    /** A última mensagem foi do criador (`true`) ou da marca (`false`). */
    from_creator: boolean;
    created_at: string;
  };
  /** Mensagens do CRIADOR ainda não lidas pela marca. */
  unread: number;
  messages_count: number;
}

export interface CampaignInboxPage {
  items: CampaignInboxItem[];
  page: number;
  totalPages: number;
  total: number;
}

export interface CampaignInboxUnread {
  total_unread: number;
  conversations_with_unread: number;
}

/** A API ainda não tem a caixa (versão antiga) ou a pessoa não tem acesso: a aba volta à lista de antes. */
export class CampaignInboxUnavailableError extends Error {
  status: number;
  constructor(status: number) {
    super("Caixa única indisponível");
    this.name = "CampaignInboxUnavailableError";
    this.status = status;
  }
}

export const isCampaignInboxUnavailable = (error: unknown): error is CampaignInboxUnavailableError => error instanceof CampaignInboxUnavailableError;

export const CAMPAIGN_INBOX_PAGE_SIZE = 50;

function headers(): Record<string, string> {
  const token = getAuthToken();
  const workspaceId = getWorkspaceId();
  if (!token) throw new Error("Token de autenticação não encontrado");
  if (!workspaceId) throw new Error("Workspace ID é obrigatório");
  return { Accept: "application/json", "Client-Type": "backoffice", Authorization: `Bearer ${token}`, "Workspace-Id": workspaceId };
}

const str = (value: unknown): string => (typeof value === "string" ? value : value == null ? "" : String(value));
const num = (value: unknown): number => (Number.isFinite(Number(value)) ? Number(value) : 0);

export function mapInboxItem(raw: unknown): CampaignInboxItem {
  const o = (raw ?? {}) as Record<string, any>;
  const campaign = (o.campaign ?? {}) as Record<string, unknown>;
  const creator = (o.creator ?? {}) as Record<string, unknown>;
  const last = (o.last_message ?? {}) as Record<string, unknown>;
  return {
    campaign_user_id: num(o.campaign_user_id),
    campaign: { id: str(campaign.id), title: str(campaign.title) },
    creator: {
      id: num(creator.id),
      name: str(creator.name),
      username: typeof creator.username === "string" && creator.username ? creator.username : null,
      avatar: typeof creator.avatar === "string" && creator.avatar ? creator.avatar : null,
    },
    last_message: {
      id: str(last.id),
      body: str(last.body),
      has_attachments: last.has_attachments === true,
      sender_id: num(last.sender_id),
      from_creator: last.from_creator !== false,
      created_at: str(last.created_at),
    },
    unread: Math.max(0, num(o.unread)),
    messages_count: Math.max(0, num(o.messages_count)),
  };
}

export async function listCampaignInbox(options: { page?: number; perPage?: number; unreadOnly?: boolean; campaignId?: string; q?: string } = {}): Promise<CampaignInboxPage> {
  const search = new URLSearchParams({ page: String(options.page ?? 1), per_page: String(Math.min(options.perPage ?? CAMPAIGN_INBOX_PAGE_SIZE, 100)) });
  if (options.unreadOnly) search.set("unread_only", "true");
  if (options.campaignId) search.set("campaign_id", options.campaignId);
  if (options.q?.trim()) search.set("q", options.q.trim().slice(0, 100));
  const response = await fetch(getApiUrl(`/campaign-inbox?${search.toString()}`), { headers: headers() });
  const body = (await response.json().catch(() => null)) as { data?: unknown[]; meta?: { page?: number; total?: number; total_pages?: number } } | null;
  // 404 (rota inexistente numa API antiga) e 403 (sem acesso): não é erro da tela, só "sem caixa": volta ao modo de antes.
  if (response.status === 404 || response.status === 403) throw new CampaignInboxUnavailableError(response.status);
  if (!response.ok) throw buildApiError(response.status, body, "Não foi possível carregar a caixa de conversas");
  const items = (Array.isArray(body?.data) ? body.data : []).map(mapInboxItem);
  return { items, page: num(body?.meta?.page) || 1, totalPages: num(body?.meta?.total_pages) || 1, total: num(body?.meta?.total) || items.length };
}

export async function getCampaignInboxUnread(): Promise<CampaignInboxUnread> {
  const response = await fetch(getApiUrl("/campaign-inbox/unread"), { headers: headers() });
  const body = (await response.json().catch(() => null)) as { data?: Record<string, unknown> } | null;
  if (response.status === 404 || response.status === 403) throw new CampaignInboxUnavailableError(response.status);
  if (!response.ok) throw buildApiError(response.status, body, "Não foi possível carregar as não lidas");
  return { total_unread: Math.max(0, num(body?.data?.total_unread)), conversations_with_unread: Math.max(0, num(body?.data?.conversations_with_unread)) };
}

/** Item da caixa → a conversa que a aba Criadores já sabe abrir (o `id` segue o formato `campanha:criador`). */
export function inboxToConversation(item: CampaignInboxItem): Conversation {
  const last = item.last_message;
  const text = last.body.trim() || (last.has_attachments ? "Anexo" : "");
  return {
    id: `${item.campaign.id}:${item.creator.id}`,
    campaignId: item.campaign.id,
    influencerId: String(item.creator.id),
    name: item.creator.name || item.creator.username || "Criador",
    avatar: item.creator.avatar ?? undefined,
    campaign: item.campaign.title,
    preview: last.from_creator ? text : `Você: ${text}`,
    unread: item.unread,
    at: last.created_at,
  };
}
