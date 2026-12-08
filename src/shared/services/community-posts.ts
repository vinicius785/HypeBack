/**
 * Moderação de posts da comunidade — escopo **global (super-admin)**.
 *
 * Mesmas particularidades de `groups.ts`: sem header `Workspace-Id`, protegido
 * por `PlatformAdminGuard`, listagem por cursor preservando `meta`.
 *
 * Complementa a moderação por grupo: aqui entram também os posts do feed geral
 * (sem grupo), que a rota de grupos não enxerga.
 */
import { shieldFetch } from "@/lib/admin/shield";
import { getApiUrl, getAuthToken } from "@/lib/utils/api";
import type { CursorMeta, GroupPost, GroupPostAuthor } from "@/shared/types";

const BASE = "/admin/community/posts";

/** Referência ao grupo do post — `null` quando o post é do feed geral. */
export interface CommunityPostGroupRef {
  id: string;
  name: string;
  color: string;
}

export interface CommunityPostModeration extends GroupPost {
  group: CommunityPostGroupRef | null;
}

export interface CommunityPostPage {
  items: CommunityPostModeration[];
  meta: CursorMeta;
}

/** `all` = tudo, `none` = apenas feed geral, ou o id de um grupo. */
export type CommunityPostScope = string;

export interface ListCommunityPostsParams {
  search?: string;
  group?: CommunityPostScope;
  cursor?: string | null;
  limit?: number;
}

function authHeaders(): Record<string, string> {
  return {
    Accept: "application/json",
    "Client-Type": "backoffice",
    Authorization: `Bearer ${getAuthToken() ?? ""}`,
    // NÃO incluir "Workspace-Id" — escopo global (PlatformAdminGuard).
  };
}

async function failWith(res: Response, fallback: string): Promise<never> {
  let message = fallback;
  try {
    const body = await res.json();
    if (typeof body?.message === "string") message = body.message;
  } catch {
    /* corpo não-JSON — mantém fallback */
  }
  throw Object.assign(new Error(message), { status: res.status });
}

export async function listCommunityPosts(
  params: ListCommunityPostsParams = {},
): Promise<CommunityPostPage> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.group && params.group !== "all") qs.set("group", params.group);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";

  const res = await fetch(getApiUrl(`${BASE}${suffix}`), {
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao listar posts (${res.status})`);

  const json = await res.json();
  return {
    items: (json.data ?? []) as CommunityPostModeration[],
    meta: json.meta ?? { next_cursor: null, has_more: false },
  };
}

/** Soft-delete de qualquer post da comunidade (com ou sem grupo). 204. */
export async function deleteCommunityPost(postId: string): Promise<void> {
  const res = await shieldFetch(getApiUrl(`${BASE}/${postId}`), {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao excluir o post (${res.status})`);
}

/**
 * Comentário de uma publicação, como a API devolve (`buildPostComment`).
 *
 * Sem `likes_count`: não existe curtida de comentário em lugar nenhum do produto — só
 * `community_post_likes`, que é de publicação. O campo chegou a estar no contrato que
 * propus e foi cortado por não ter nada atrás dele.
 */
export interface PostComment {
  id: string;
  post_id: string;
  /** `null` na raiz; preenchido quando o item é resposta de outro comentário. */
  parent_id: string | null;
  author: GroupPostAuthor;
  content: string;
  /** Respostas têm 1 nível só, então aqui isto é sempre 0. */
  replies_count: number;
  created_at: string;
}

export interface PostCommentPage {
  items: PostComment[];
  meta: CursorMeta;
}

export interface ListPostCommentsParams {
  cursor?: string | null;
  limit?: number;
}

function commentPage(json: unknown): PostCommentPage {
  const body = json as { data?: PostComment[]; meta?: CursorMeta };
  return {
    // `data`, não `items`: é o envelope que a listagem de publicações já usa.
    items: body.data ?? [],
    meta: body.meta ?? { next_cursor: null, has_more: false },
  };
}

function listQuery(params: ListPostCommentsParams): string {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  return qs.toString() ? `?${qs.toString()}` : "";
}

/** Comentários-raiz de uma publicação. As respostas vêm por `listPostCommentReplies`. */
export async function listPostComments(
  postId: string,
  params: ListPostCommentsParams = {},
): Promise<PostCommentPage> {
  const res = await fetch(getApiUrl(`${BASE}/${postId}/comments${listQuery(params)}`), {
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao listar comentários (${res.status})`);
  return commentPage(await res.json());
}

/** Respostas de um comentário — 1 nível só, como no app. */
export async function listPostCommentReplies(
  postId: string,
  commentId: string,
  params: ListPostCommentsParams = {},
): Promise<PostCommentPage> {
  const res = await fetch(
    getApiUrl(`${BASE}/${postId}/comments/${commentId}/replies${listQuery(params)}`),
    { headers: authHeaders() },
  );
  if (!res.ok) return failWith(res, `Falha ao listar as respostas (${res.status})`);
  return commentPage(await res.json());
}

/**
 * Remove um comentário. 204.
 *
 * Numa raiz leva as respostas junto, e o `comments_count` da publicação desconta todas —
 * é o mesmo serviço que o app usa. Por isso quem chama invalida a lista de publicações.
 */
export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  const res = await shieldFetch(getApiUrl(`${BASE}/${postId}/comments/${commentId}`), {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) return failWith(res, `Falha ao remover o comentário (${res.status})`);
}
