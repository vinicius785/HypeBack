/**
 * Hooks React Query da moderação de posts da comunidade — escopo global
 * (super-admin), como `use-groups.ts`.
 */
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import {
  createCommunityPost,
  deleteCommunityPost,
  createPostComment,
  deletePostComment,
  type CreatePostCommentInput,
  listCommunityPosts,
  listPostCommentReplies,
  listPostComments,
  type CreateCommunityPostInput,
} from "@/shared/services/community-posts";
import { groupKeys } from "@/hooks/use-groups";

const PAGE_SIZE = 20;

/**
 * Política do Admin: 4xx não se repete, porque o resultado não muda; rede e 5xx, até 2 vezes
 * (`use-admin-queries.ts`, `adminRetry`).
 *
 * Não dá para reusar o `adminRetry` aqui: ele só reconhece `AdminApiError`, e este serviço joga
 * um `Error` comum com `status` colado (o `failWith` de `community-posts.ts`). Trocar o erro do
 * serviço mexeria na listagem de publicações, que funciona — então a política é relida aqui, do
 * jeito que este erro é.
 *
 * Sem isto, a rota ausente (404) fica ~15s repetindo enquanto a tela diz "Carregando comentários…":
 * medido no preview antes de existir a rota.
 */
function commentsRetry(failureCount: number, error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  if (typeof status === "number" && status >= 400 && status < 500) return false;
  return failureCount < 2;
}

export const communityPostKeys = {
  all: ["admin-community-posts"] as const,
  list: (group: string, search: string) =>
    ["admin-community-posts", "list", group, search] as const,
  comments: (postId: string) =>
    ["admin-community-posts", "comments", postId] as const,
  replies: (postId: string, commentId: string) =>
    ["admin-community-posts", "comments", postId, "replies", commentId] as const,
};

export function useCommunityPosts(
  params: { group?: string; search?: string } = {},
) {
  const group = params.group ?? "all";
  const search = params.search ?? "";
  return useInfiniteQuery({
    queryKey: communityPostKeys.list(group, search),
    queryFn: ({ pageParam }) =>
      listCommunityPosts({
        group,
        search: search || undefined,
        cursor: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) =>
      last.meta.has_more ? last.meta.next_cursor : undefined,
    // Trocar o filtro ou digitar na busca mantém a lista anterior na tela (esmaecida) até a nova chegar.
    placeholderData: keepPreviousData,
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Publica no feed como um dos autores oficiais.
 *
 * Invalida o feed inteiro em vez de encaixar o post novo no começo da lista: a ordem do feed é do
 * servidor (cursor), e enfiar um item à mão deixaria a página e o cursor fora de passo na hora de
 * carregar mais. O feed tem `staleTime` curto, então a volta é rápida.
 */
export function useCreateCommunityPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCommunityPostInput) => createCommunityPost(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}

export function useDeleteCommunityPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => deleteCommunityPost(postId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
      // O post pode estar num grupo: `posts_count` e a aba Conteúdos mudam.
      queryClient.invalidateQueries({ queryKey: groupKeys.all });
    },
  });
}

/**
 * Comentários-raiz de uma publicação. `enabled` porque a lista só é buscada quando o
 * moderador abre os comentários daquele post — o feed traz 20 posts por página e buscar
 * tudo de antemão seriam 20 requisições para ler, no máximo, uma.
 */
export function usePostComments(postId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: communityPostKeys.comments(postId),
    queryFn: ({ pageParam }) =>
      listPostComments(postId, { cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) =>
      last.meta.has_more ? last.meta.next_cursor : undefined,
    enabled,
    retry: commentsRetry,
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  });
}

/** Respostas de um comentário — buscadas só quando o moderador abre aquele fio. */
export function usePostCommentReplies(
  postId: string,
  commentId: string,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: communityPostKeys.replies(postId, commentId),
    queryFn: ({ pageParam }) =>
      listPostCommentReplies(postId, commentId, { cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) =>
      last.meta.has_more ? last.meta.next_cursor : undefined,
    enabled,
    retry: commentsRetry,
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Comenta numa publicação, ou responde um comentário.
 *
 * Invalida tudo, como o excluir ao lado e pelo mesmo motivo: o `comments_count` da publicação
 * muda, e ele aparece no feed. Mostrar o comentário novo com o contador velho seria mentir
 * num número que o servidor entrega certo.
 */
export function useCreatePostComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<CreatePostCommentInput, "postId">) => createPostComment({ ...input, postId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}

export function useDeletePostComment(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => deletePostComment(postId, commentId),
    onSuccess: () => {
      // Apagar uma raiz leva as respostas junto e o `comments_count` do post desconta
      // todas, então a lista de publicações também sai do ar — senão o número mente.
      queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}
