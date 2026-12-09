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
  let code: string | undefined;
  try {
    const body = await res.json();
    if (typeof body?.message === "string") message = body.message;
    // O `code` do contrato (`author_not_official`, `group_not_found`…) vem junto para quem
    // precisa traduzi-lo; quem não usa continua lendo só `message` e `status`.
    if (typeof body?.code === "string") code = body.code;
  } catch {
    /* corpo não-JSON — mantém fallback */
  }
  throw Object.assign(new Error(message), { status: res.status, code });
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

/**
 * O que o Backoffice manda para publicar no feed. `authorId` é obrigatório e precisa ser de
 * alguém com selo: a API recusa com `author_not_official` quem não tem. É NÚMERO — o `id` do
 * membro é texto deste lado, então quem chama converte na borda.
 *
 * Sem `groupId`: a publicação vai para o feed geral. A API aceita o grupo, e o Backoffice ainda
 * não oferece essa escolha (decisão do Vinicius em 08/12: só o feed geral por enquanto).
 */
export interface CreateCommunityPostInput {
  content: string;
  authorId: number;
  imageUrl?: string | null;
  videoUrl?: string | null;
  videoThumbnailUrl?: string | null;
}

/** Limite do texto no servidor. Passar disso é 422, então a tela corta antes. */
export const POST_CONTENT_MAX = 2000;

/**
 * Publica no feed da comunidade como um dos autores oficiais. A API grava `origin='backoffice'`,
 * não pontua e não notifica ninguém — é publicação da plataforma, não de criador.
 *
 * Devolve o MESMO objeto da listagem, então o post novo entra no feed sem recarregar.
 */
export async function createCommunityPost(input: CreateCommunityPostInput): Promise<CommunityPostModeration> {
  const res = await shieldFetch(getApiUrl(BASE), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      content: input.content,
      authorId: input.authorId,
      ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      ...(input.videoUrl ? { videoUrl: input.videoUrl } : {}),
      ...(input.videoThumbnailUrl ? { videoThumbnailUrl: input.videoThumbnailUrl } : {}),
    }),
  });
  if (!res.ok) return failWith(res, "Não foi possível publicar.");
  const json = await res.json();
  return (json.data ?? json) as CommunityPostModeration;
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
 * Limite do texto de um comentário no servidor: `@Length(1, 500)`.
 *
 * A rota do admin APARA antes de validar, então os 500 valem sobre o texto já sem as pontas. O
 * composer conta `text.length`, o cru, e corta no `maxLength`: aparado nunca é maior que o cru,
 * então cortar em 500 aqui nunca deixa passar o que o servidor recusaria.
 */
export const COMMENT_CONTENT_MAX = 500;

export interface CreatePostCommentInput {
  postId: string;
  content: string;
  /** Conta oficial ou personagem de quem o comentário sai, como no `createCommunityPost`. */
  authorId: number;
  /**
   * O comentário respondido, quando é resposta.
   *
   * Vai o id do item em que se clicou "Responder", INCLUSIVE quando ele já é uma resposta: a
   * conversa tem dois níveis, e a API sobe sozinha até a raiz. Subir aqui no cliente pareceria
   * igual e notificaria a pessoa errada, sem erro nenhum.
   */
  parentId?: string | null;
}

/**
 * Comenta numa publicação pelo Backoffice, como conta oficial ou personagem.
 *
 * Devolve o comentário criado no mesmo formato da listagem (`buildPostComment`), então ele entra
 * na lista sem recarregar.
 */
export async function createPostComment(input: CreatePostCommentInput): Promise<PostComment> {
  const res = await shieldFetch(getApiUrl(`${BASE}/${input.postId}/comments`), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      content: input.content,
      authorId: input.authorId,
      ...(input.parentId ? { parentId: input.parentId } : {}),
    }),
  });
  if (!res.ok) return failWith(res, "Não foi possível comentar.");
  const json = await res.json();
  return (json.data ?? json) as PostComment;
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
