/**
 * Camada de API dos Grupos da Comunidade — escopo **global (super-admin)**.
 *
 * Particularidades (espelha `admin-dashboard.ts`):
 * - **NÃO** envia header `Workspace-Id` — as rotas operam em escopo global.
 * - Backend protege com `PlatformAdminGuard` (`users.platform_role = 'admin'`).
 * - Base `/admin/community/groups` (resolve para
 *   `/api/backoffice/admin/community/groups` via `VITE_SERVER_URL`).
 * - Listagens preservam `meta` (cursor) — diferente do `apiGet` genérico, que o
 *   descartaria. Usar com `useInfiniteQuery`.
 *
 * Contrato: backend-community-groups-spec.md (§4).
 */
import { shieldFetch } from "@/lib/admin/shield";
import { getApiUrl, getAuthToken } from "@/lib/utils/api";
import type {
  CommunityGroup,
  CommunityGroupDetail,
  CommunityGroupMembersPage,
  CommunityGroupModerator,
  CommunityGroupPage,
  CreateGroupPayload,
  GroupMembersBulkResult,
  GroupPostPage,
  GroupStatusFilter,
  UpdateGroupPayload,
} from "@/shared/types";

const BASE = "/admin/community/groups";

// ---------------------------------------------------------------------------
// Validação de capa (client-side) — limite 5MB, jpeg/png/webp.
// Mesma whitelist do upload de thumbnail das Lives (§2.1 da spec).
// ---------------------------------------------------------------------------

export const GROUP_COVER_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  acceptedMimes: ["image/jpeg", "image/jpg", "image/png", "image/webp"] as const,
} as const;

/** Retorna mensagem de erro (PT-BR) ou `null` se o arquivo for válido. */
export function validateGroupCoverFile(file: File): string | null {
  if (file.size > GROUP_COVER_LIMITS.maxBytes) {
    return `A imagem "${file.name}" excede o limite de 5 MB.`;
  }
  if (
    !(GROUP_COVER_LIMITS.acceptedMimes as readonly string[]).includes(file.type)
  ) {
    return `Formato inválido (${file.type || "desconhecido"}). Use JPEG, PNG ou WebP.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Helpers internos — auth global (sem Workspace-Id) + parsing de erro.
// ---------------------------------------------------------------------------

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: "application/json",
    "Client-Type": "backoffice",
    Authorization: `Bearer ${getAuthToken() ?? ""}`,
    // NÃO incluir "Workspace-Id" — escopo global (PlatformAdminGuard).
    ...extra,
  };
}

async function failWith(res: Response, fallback: string): Promise<never> {
  let message = fallback;
  let code: string | undefined;
  try {
    const body = await res.json();
    if (typeof body?.message === "string") message = body.message;
    // Códigos de domínio (`member_is_moderator`, `campaign_group_managed`…): vêm em `code` ou `error`.
    const raw = body?.code ?? body?.error;
    if (typeof raw === "string") code = raw;
  } catch {
    /* corpo não-JSON — mantém fallback */
  }
  throw Object.assign(new Error(message), { status: res.status, code });
}

/** Escrita com corpo JSON (POST/PATCH/DELETE). Lida com 204 (sem corpo). */
async function writeJson<T>(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await shieldFetch(getApiUrl(path), {
    method,
    headers: authHeaders(
      body !== undefined ? { "Content-Type": "application/json" } : undefined,
    ),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) return failWith(res, `Falha na requisição (${res.status})`);
  if (res.status === 204) return undefined as T;
  const json = await res.json();
  return (json?.data !== undefined ? json.data : json) as T;
}

// ---------------------------------------------------------------------------
// Listagem (cursor) — preserva `meta`.
// ---------------------------------------------------------------------------

export interface ListGroupsParams {
  search?: string;
  /** Default do backend é `active`; só enviamos quando difere. */
  status?: GroupStatusFilter;
  cursor?: string | null;
  limit?: number;
}

export async function listGroups(
  params: ListGroupsParams = {},
): Promise<CommunityGroupPage> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status && params.status !== "active") qs.set("status", params.status);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";

  const res = await fetch(getApiUrl(`${BASE}${suffix}`), {
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao listar grupos (${res.status})`);

  const json = await res.json();
  return {
    items: (json.data ?? []) as CommunityGroup[],
    meta: json.meta ?? { next_cursor: null, has_more: false },
  };
}

// ---------------------------------------------------------------------------
// Detalhe / CRUD
// ---------------------------------------------------------------------------

export async function getGroup(id: string): Promise<CommunityGroupDetail> {
  const res = await fetch(getApiUrl(`${BASE}/${id}`), {
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao carregar grupo (${res.status})`);
  const json = await res.json();
  return (json.data ?? json) as CommunityGroupDetail;
}

export function createGroup(
  payload: CreateGroupPayload,
): Promise<CommunityGroupDetail> {
  return writeJson<CommunityGroupDetail>("POST", BASE, payload);
}

export function updateGroup(
  id: string,
  payload: UpdateGroupPayload,
): Promise<CommunityGroupDetail> {
  return writeJson<CommunityGroupDetail>("PATCH", `${BASE}/${id}`, payload);
}

// ---------------------------------------------------------------------------
// Participantes (convidar criadores, remover) — `/admin/community/groups/:id/members`
// ---------------------------------------------------------------------------

export interface ListGroupMembersParams {
  q?: string;
  page?: number;
  per_page?: number;
}

export async function listGroupMembers(
  id: string,
  params: ListGroupMembersParams = {},
): Promise<CommunityGroupMembersPage> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  qs.set("page", String(params.page ?? 1));
  qs.set("per_page", String(params.per_page ?? 20));
  const res = await fetch(getApiUrl(`${BASE}/${id}/members?${qs.toString()}`), { headers: authHeaders() });
  if (!res.ok) return failWith(res, `Falha ao listar os participantes (${res.status})`);
  const json = await res.json();
  const items = (json.data ?? []) as CommunityGroupMembersPage["items"];
  return {
    items,
    meta: json.meta ?? { page: 1, per_page: items.length, total: items.length, total_pages: 1 },
  };
}

/** Adiciona criadores ao grupo em lote (o admin sempre pode, mesmo com a entrada trancada). Uma linha de resultado por criador. */
export async function addGroupMembersBulk(id: string, userIds: number[]): Promise<GroupMembersBulkResult> {
  const res = await shieldFetch(getApiUrl(`${BASE}/${id}/members/bulk`), {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ user_ids: userIds }),
  });
  if (!res.ok) return failWith(res, `Falha ao adicionar os criadores (${res.status})`);
  const json = await res.json();
  const items = (json.data ?? []) as GroupMembersBulkResult["items"];
  const count = (status: string) => items.filter((row) => row.status === status).length;
  return {
    items,
    meta: json.meta ?? { joined: count("joined"), already_member: count("already_member"), failed: count("failed") },
  };
}

export function removeGroupMember(id: string, userId: number): Promise<void> {
  return writeJson<void>("DELETE", `${BASE}/${id}/members/${userId}`);
}

/** Soft-delete (`deleted_at`). 204 No Content. */
export function deleteGroup(id: string): Promise<void> {
  return writeJson<void>("DELETE", `${BASE}/${id}`);
}

// ---------------------------------------------------------------------------
// Upload de imagem (multipart, campo `image`) — mesma rota (§4.8) serve capa de
// grupo e imagem de post. Fluxo: subir → usar a `url` retornada em `cover_url`
// (grupo) ou `image_url` (post). Upload deferido até o submit.
// ---------------------------------------------------------------------------

export async function uploadCommunityImage(file: File): Promise<{ url: string }> {
  const formData = new FormData();
  formData.append("image", file);

  const res = await shieldFetch(getApiUrl(`${BASE}/uploads`), {
    method: "POST",
    // Sem Content-Type — o browser injeta o boundary do multipart.
    headers: authHeaders(),
    body: formData,
  });
  if (!res.ok) return failWith(res, "Falha ao enviar a imagem");

  const json = await res.json();
  return (json.data ?? json) as { url: string };
}

/** Alias semântico para o upload da capa do grupo. */
export const uploadGroupCover = uploadCommunityImage;

// ---------------------------------------------------------------------------
// Vídeo do post (migration 089) — rota dedicada, campo `video`, 100MB.
//
// Endpoint separado do de imagem porque o backend usa outro storage: imagem vai
// pro disco do container, vídeo vai pro Spaces (100MB não sobrevive a
// um redeploy). O contrato de resposta é o mesmo (`{ url }`).
// ---------------------------------------------------------------------------

export const COMMUNITY_VIDEO_LIMITS = {
  maxBytes: 100 * 1024 * 1024,
  /** Teto de duração combinado com produto. Validado aqui — o backend não decodifica o container. */
  maxDurationSeconds: 180,
  acceptedMimes: [
    "video/mp4",
    "video/quicktime",
    "video/x-m4v",
    "video/webm",
  ] as const,
} as const;

/** Erro (PT-BR) ou `null`. Só checa o que dá pra saber sem ler o arquivo. */
export function validateCommunityVideoFile(file: File): string | null {
  if (file.size > COMMUNITY_VIDEO_LIMITS.maxBytes) {
    return `O vídeo "${file.name}" excede o limite de 100 MB.`;
  }
  if (
    !(COMMUNITY_VIDEO_LIMITS.acceptedMimes as readonly string[]).includes(
      file.type,
    )
  ) {
    return `Formato inválido (${file.type || "desconhecido"}). Use MP4, MOV, M4V ou WebM.`;
  }
  return null;
}

export interface VideoProbe {
  durationSeconds: number;
  /** Primeiro frame como JPEG. `null` quando o navegador bloqueia o canvas. */
  poster: File | null;
}

/**
 * Lê duração e captura o primeiro frame do vídeo no navegador.
 *
 * O poster evita o card de post abrir preto até o player bufferizar — o app faz
 * o mesmo. `seek` para 0.1s porque o frame do instante 0 costuma vir preto.
 *
 * Falha graciosa: se o navegador não decodificar o container (MOV/HEVC no
 * Chrome, por exemplo), devolve `durationSeconds: 0` e `poster: null` — o
 * composer trata 0 como "não deu pra medir" e deixa passar, já que o limite
 * duro de tamanho o backend garante.
 */
export function probeVideoFile(file: File): Promise<VideoProbe> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const finish = (probe: VideoProbe) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(probe);
    };

    // Rede local/arquivo grande: não deixa o composer travar esperando decode.
    const timeout = window.setTimeout(
      () => finish({ durationSeconds: 0, poster: null }),
      8000,
    );

    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish({ durationSeconds: 0, poster: null });
    };

    video.onloadedmetadata = () => {
      const durationSeconds = Number.isFinite(video.duration)
        ? video.duration
        : 0;
      video.currentTime = Math.min(0.1, durationSeconds || 0);

      video.onseeked = () => {
        window.clearTimeout(timeout);
        try {
          const canvas = document.createElement("canvas");
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d");
          if (!ctx || !canvas.width || !canvas.height) {
            finish({ durationSeconds, poster: null });
            return;
          }
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) =>
              finish({
                durationSeconds,
                poster: blob
                  ? new File([blob], "poster.jpg", { type: "image/jpeg" })
                  : null,
              }),
            "image/jpeg",
            0.8,
          );
        } catch {
          finish({ durationSeconds, poster: null });
        }
      };
    };

    video.src = url;
  });
}

/** Sobe o vídeo (campo `video`) e devolve a URL pública. */
export async function uploadCommunityVideo(file: File): Promise<{ url: string }> {
  const formData = new FormData();
  formData.append("video", file);

  const res = await shieldFetch(getApiUrl(`${BASE}/uploads/video`), {
    method: "POST",
    // Sem Content-Type — o browser injeta o boundary do multipart.
    headers: authHeaders(),
    body: formData,
  });
  if (!res.ok) return failWith(res, "Falha ao enviar o vídeo");

  const json = await res.json();
  return (json.data ?? json) as { url: string };
}

// ---------------------------------------------------------------------------
// Moderadores (§4.6)
// ---------------------------------------------------------------------------

/** Promove um usuário a moderador do grupo. */
export function addGroupModerator(
  id: string,
  userId: string,
): Promise<CommunityGroupModerator> {
  return writeJson<CommunityGroupModerator>(
    "POST",
    `${BASE}/${id}/moderators`,
    { user_id: userId },
  );
}

/** Rebaixa o moderador para `member` (não remove do grupo). 204. */
export function removeGroupModerator(
  id: string,
  userId: string,
): Promise<void> {
  return writeJson<void>("DELETE", `${BASE}/${id}/moderators/${userId}`);
}

// ---------------------------------------------------------------------------
// Moderação de conteúdo (§4.7)
// ---------------------------------------------------------------------------

export interface ListGroupPostsParams {
  cursor?: string | null;
  limit?: number;
}

export async function listGroupPosts(
  id: string,
  params: ListGroupPostsParams = {},
): Promise<GroupPostPage> {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";

  const res = await fetch(getApiUrl(`${BASE}/${id}/posts${suffix}`), {
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao listar conteúdos (${res.status})`);

  const json = await res.json();
  return {
    items: (json.data ?? []) as GroupPostPage["items"],
    meta: json.meta ?? { next_cursor: null, has_more: false },
  };
}

// ---------------------------------------------------------------------------
// Chat do grupo (o que os membros veem no app) — `/admin/community/groups/:id/messages`
// ---------------------------------------------------------------------------

export interface GroupChatMessage {
  id: string;
  text: string;
  created_at: string;
  image_url: string | null;
  video_url: string | null;
  video_thumbnail_url: string | null;
  attachments: Array<string | { url?: string }> | null;
  author: { id?: string | number; name?: string; avatar_url?: string | null } | null;
}

export interface GroupMessagePage {
  items: GroupChatMessage[];
  meta: { next_cursor: string | null; has_more: boolean };
}

/** Mensagens do chat, da mais nova para a mais antiga; `cursor` (do `next_cursor` da página anterior) traz as mais antigas. */
export async function listGroupMessages(
  id: string,
  params: { limit?: number; cursor?: string | null } = {},
): Promise<GroupMessagePage> {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(getApiUrl(`${BASE}/${id}/messages${suffix}`), { headers: authHeaders() });
  if (!res.ok) return failWith(res, `Falha ao carregar o chat (${res.status})`);
  const json = await res.json();
  return {
    items: (json.data ?? []) as GroupChatMessage[],
    meta: json.meta ?? { next_cursor: null, has_more: false },
  };
}

/** Apaga uma mensagem do chat (moderação). 204. */
export function deleteGroupMessage(id: string, messageId: string): Promise<void> {
  return writeJson<void>("DELETE", `${BASE}/${id}/messages/${messageId}`);
}

/** Soft-delete de um post do grupo (moderação). 204. */
export function deleteGroupPost(id: string, postId: string): Promise<void> {
  return writeJson<void>("DELETE", `${BASE}/${id}/posts/${postId}`);
}

/** Payload de mensagem no chat do grupo pelo backoffice (`content` vai como `text`). */
export interface CreateGroupPostPayload {
  content: string;
  image_url?: string | null;
  /** Vídeo já enviado por `uploadCommunityVideo`. */
  video_url?: string | null;
  /** Poster extraído do vídeo no navegador (canvas). */
  video_thumbnail_url?: string | null;
}

/**
 * Manda uma mensagem para o CHAT do grupo em nome do admin logado (o que o app mostra dentro do grupo). A lista de publicações
 * (`/posts`) fica só para moderação: ver e apagar o que está no feed. Texto até 2000; foto e vídeo já enviados pelos uploads.
 */
export function createGroupPost(
  id: string,
  payload: CreateGroupPostPayload,
): Promise<unknown> {
  return writeJson<unknown>("POST", `${BASE}/${id}/messages`, {
    ...(payload.content ? { text: payload.content } : {}),
    ...(payload.image_url ? { image_url: payload.image_url } : {}),
    ...(payload.video_url ? { video_url: payload.video_url } : {}),
    ...(payload.video_thumbnail_url
      ? { video_thumbnail_url: payload.video_thumbnail_url }
      : {}),
  });
}
