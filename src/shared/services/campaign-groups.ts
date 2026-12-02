import { shieldFetch } from "@/lib/admin/shield";
import {
  getApiUrl,
  getAuthToken,
  getWorkspaceId,
} from "@/lib/utils/api";

export interface CampaignCommunityGroup {
  id: string;
  name: string;
  description: string;
  cover_url?: string | null;
  members_count: number;
  auto_join_on_approval: boolean;
  /** Entra no instante em que se inscreve pelo app, sem esperar aprovação. Ausente em respostas antigas = desligada. */
  auto_join_on_application?: boolean;
  remove_on_campaign_exit: boolean;
  share_url: string;
}

export interface CampaignGroupParticipant {
  campaign_user_id: number;
  user_id: number;
  name: string;
  email: string;
  campaign_status: string;
  group_member_id?: number | null;
  is_member: boolean;
  sync_status?: "joined" | "failed" | "removed" | null;
  sync_attempts?: number | null;
  sync_error?: string | null;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

interface ApiPage<T> {
  data: T[];
  meta: PaginationMeta;
}

function headers(json = false): Record<string, string> {
  const workspaceId = getWorkspaceId();
  if (!workspaceId) throw new Error("Workspace ID é obrigatório");
  return {
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
    "Client-Type": "backoffice",
    Authorization: `Bearer ${getAuthToken() ?? ""}`,
    "Workspace-Id": workspaceId,
  };
}

async function parse<T>(response: Response, fallback: string): Promise<T> {
  if (!response.ok) {
    let message = fallback;
    try {
      const body = await response.json();
      if (typeof body?.message === "string") message = body.message;
    } catch {
      // Mantém a mensagem segura; o corpo pode não ser JSON.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const base = (campaignId: string) =>
  `/campaigns/${encodeURIComponent(campaignId)}/community-groups`;

export async function listCampaignGroups(
  campaignId: string,
): Promise<CampaignCommunityGroup[]> {
  const response = await fetch(getApiUrl(base(campaignId)), {
    headers: headers(),
  });
  const body = await parse<{ data: CampaignCommunityGroup[] }>(
    response,
    "Falha ao carregar grupos da campanha",
  );
  return body.data;
}

export async function createCampaignGroup(
  campaignId: string,
  payload: {
    name: string;
    description: string;
    auto_join_on_approval: boolean;
    auto_join_on_application: boolean;
    remove_on_campaign_exit: boolean;
  },
): Promise<CampaignCommunityGroup> {
  const response = await shieldFetch(getApiUrl(base(campaignId)), {
    method: "POST",
    headers: headers(true),
    body: JSON.stringify(payload),
  });
  const body = await parse<{ data: CampaignCommunityGroup }>(
    response,
    "Falha ao criar grupo",
  );
  return body.data;
}

export async function updateCampaignGroupLink(
  campaignId: string,
  groupId: string,
  // Os TRÊS campos sempre juntos: o que faltar a API assume no padrão e sobrescreve o valor atual.
  payload: {
    auto_join_on_approval: boolean;
    auto_join_on_application: boolean;
    remove_on_campaign_exit: boolean;
  },
): Promise<CampaignCommunityGroup> {
  const response = await shieldFetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}`),
    {
      method: "PUT",
      headers: headers(true),
      body: JSON.stringify(payload),
    },
  );
  const body = await parse<{ data: CampaignCommunityGroup }>(
    response,
    "Falha ao salvar configuração do grupo",
  );
  return body.data;
}

/**
 * Envia/atualiza a capa (cover) de um grupo da campanha (#25). Multipart —
 * não define Content-Type manualmente (o browser adiciona o boundary).
 */
export async function uploadCampaignGroupCover(
  campaignId: string,
  groupId: string,
  file: File,
): Promise<{ cover_url: string }> {
  const workspaceId = getWorkspaceId();
  if (!workspaceId) throw new Error("Workspace ID é obrigatório");

  const form = new FormData();
  form.append("file", file);

  const response = await shieldFetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}/cover`),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Client-Type": "backoffice",
        Authorization: `Bearer ${getAuthToken() ?? ""}`,
        "Workspace-Id": workspaceId,
      },
      body: form,
    },
  );
  const body = await parse<{ data: { cover_url: string } }>(
    response,
    "Falha ao enviar a capa do grupo",
  );
  return body.data;
}

export async function listCampaignGroupParticipants(
  campaignId: string,
  groupId: string,
  params: { page: number; per_page: number; search?: string; status?: string },
): Promise<ApiPage<CampaignGroupParticipant>> {
  const query = new URLSearchParams({
    page: String(params.page),
    per_page: String(params.per_page),
  });
  if (params.search) query.set("search", params.search);
  if (params.status && params.status !== "all") {
    query.set("status", params.status);
  }
  const response = await fetch(
    getApiUrl(
      `${base(campaignId)}/${encodeURIComponent(groupId)}/participants?${query}`,
    ),
    { headers: headers() },
  );
  return parse<ApiPage<CampaignGroupParticipant>>(
    response,
    "Falha ao carregar participantes",
  );
}

/** Resultado por pessoa; o motivo da falha pode vir em `error`, `message` ou `sync_error`. */
export interface BulkAddItem {
  campaign_user_id: number;
  status: "joined" | "already_member" | "failed";
  error?: string | null;
  message?: string | null;
  sync_error?: string | null;
}

export interface BulkAddResult {
  data: BulkAddItem[];
  meta: {
    requested: number;
    joined: number;
    already_member: number;
    failed: number;
  };
}

export async function bulkAddCampaignGroupMembers(
  campaignId: string,
  groupId: string,
  campaignUserIds: number[],
): Promise<BulkAddResult> {
  const response = await shieldFetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}/members/bulk`),
    {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify({ campaign_user_ids: campaignUserIds }),
    },
  );
  return parse(response, "Falha ao adicionar participantes ao grupo");
}

/** Arquivo já enviado ao storage: a `url` vai na publicação; `name` é só para exibir (o storage guarda com UUID). */
export interface CampaignGroupUpload {
  url: string;
  name: string;
  size: number;
}

export interface CampaignGroupPost {
  id: string;
  content: string;
  /** Foto da mensagem (uma por mensagem); `null` ou ausente quando não há. */
  image_url?: string | null;
  /** URLs de PDFs anexados (até 3); `[]` quando não há. */
  attachments: string[];
  /** Origem da mensagem (legado das publicações); hoje quem manda do painel é identificado por `author_id`. */
  origin: string;
  created_at: string;
  author_name: string;
  /** Id de quem escreveu (para marcar "as minhas" do lado direito). */
  author_id?: string;
}

/** Mensagem do chat do grupo como a API devolve (mesmo formato do app). */
interface CampaignGroupMessageDto {
  id: string;
  text: string | null;
  created_at: string;
  image_url?: string | null;
  attachments?: Array<string | { url?: string }> | null;
  author?: { id?: string | number; name?: string } | null;
}

function messageToPost(message: CampaignGroupMessageDto): CampaignGroupPost {
  return {
    id: String(message.id),
    content: message.text ?? "",
    image_url: message.image_url ?? null,
    attachments: (message.attachments ?? []).map((a) => (typeof a === "string" ? a : (a?.url ?? ""))).filter(Boolean),
    origin: "app",
    created_at: message.created_at,
    author_name: message.author?.name ?? "",
    author_id: message.author?.id != null ? String(message.author.id) : undefined,
  };
}

/** Página de mensagens do chat: paginação por cursor (`next_cursor` leva às mais antigas; `null` = não há mais). */
export interface CampaignGroupMessagesPage {
  data: CampaignGroupPost[];
  meta: { next_cursor: string | null; has_more: boolean };
}

/**
 * Mensagens do CHAT do grupo (o que o app mostra dentro do grupo), das mais novas para as mais antigas. As rotas
 * `.../posts` criam publicação do feed "Para você", não mensagem de chat: o chat usa `.../messages`. Sem `cursor`, vem a
 * página mais nova; com o `next_cursor` da página anterior, a página imediatamente mais antiga.
 */
export async function listCampaignGroupPosts(
  campaignId: string,
  groupId: string,
  params: { per_page: number; cursor?: string | null },
): Promise<CampaignGroupMessagesPage> {
  const query = new URLSearchParams({ limit: String(params.per_page) });
  if (params.cursor) query.set("cursor", params.cursor);
  const response = await fetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}/messages?${query}`),
    { headers: headers() },
  );
  const page = await parse<{ data?: CampaignGroupMessageDto[]; meta?: { next_cursor?: string | null; has_more?: boolean } }>(
    response,
    "Falha ao carregar as mensagens do grupo",
  );
  return {
    data: (page.data ?? []).map(messageToPost),
    meta: { next_cursor: page.meta?.next_cursor ?? null, has_more: page.meta?.has_more ?? false },
  };
}

/** Apaga uma mensagem do chat do grupo (moderação da marca). 204. */
export async function deleteCampaignGroupMessage(campaignId: string, groupId: string, messageId: string): Promise<void> {
  const response = await fetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`),
    { method: "DELETE", headers: headers() },
  );
  if (!response.ok) await parse(response, "Não foi possível apagar a mensagem");
}

/**
 * Envia uma foto (JPG, PNG, WebP) ou um PDF para anexar a uma publicação do grupo. Multipart, campo `file`; devolve a
 * `url`: a da foto vai em `image_url` e as dos PDFs em `attachments` do `createCampaignGroupPost`.
 */
export async function uploadCampaignGroupAttachment(
  campaignId: string,
  groupId: string,
  file: File,
): Promise<CampaignGroupUpload> {
  const workspaceId = getWorkspaceId();
  if (!workspaceId) throw new Error("Workspace ID é obrigatório");

  const form = new FormData();
  form.append("file", file);

  const response = await shieldFetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}/posts/attachments`),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Client-Type": "backoffice",
        Authorization: `Bearer ${getAuthToken() ?? ""}`,
        "Workspace-Id": workspaceId,
      },
      body: form,
    },
  );
  const body = await parse<{ data: CampaignGroupUpload }>(
    response,
    "Não foi possível enviar o anexo",
  );
  return body.data;
}

/** Manda uma mensagem para o chat do grupo (texto até 2000, uma foto e até 3 PDFs já enviados pelo upload de anexos). */
export async function createCampaignGroupPost(
  campaignId: string,
  groupId: string,
  content: string,
  media: { imageUrl?: string | null; attachments?: string[] } = {},
): Promise<void> {
  const response = await shieldFetch(
    getApiUrl(`${base(campaignId)}/${encodeURIComponent(groupId)}/messages`),
    {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify({
        ...(content ? { text: content } : {}),
        ...(media.imageUrl ? { image_url: media.imageUrl } : {}),
        ...(media.attachments && media.attachments.length > 0 ? { attachments: media.attachments } : {}),
      }),
    },
  );
  await parse(response, "Falha ao enviar a mensagem ao grupo");
}
