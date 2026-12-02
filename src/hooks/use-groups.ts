/**
 * Hooks React Query dos Grupos da Comunidade — escopo **global (super-admin)**.
 *
 * Diferente das Lives (workspace-scoped), as chaves NÃO são escopadas por
 * workspace: as rotas operam em escopo global (`PlatformAdminGuard`), então o
 * cache é compartilhado entre workspaces sem risco de vazamento de dados de
 * cliente.
 *
 * Contrato: backend-community-groups-spec.md (§4).
 */
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  addGroupMembersBulk,
  addGroupModerator,
  createGroup,
  createGroupPost,
  deleteGroup,
  deleteGroupMessage,
  deleteGroupPost,
  getGroup,
  listGroupMembers,
  listGroupMessages,
  listGroupPosts,
  listGroups,
  removeGroupMember,
  removeGroupModerator,
  updateGroup,
  uploadCommunityVideo,
  uploadGroupCover,
} from "@/shared/services/groups";
import type { CreateGroupPostPayload } from "@/shared/services/groups";
import type {
  CreateGroupPayload,
  GroupStatusFilter,
  UpdateGroupPayload,
} from "@/shared/types";

const LIST_PAGE_SIZE = 20;
const POSTS_PAGE_SIZE = 20;

export const groupKeys = {
  all: ["admin-groups"] as const,
  list: (status: GroupStatusFilter, search: string) =>
    ["admin-groups", "list", status, search] as const,
  detail: (id: string) => ["admin-groups", "detail", id] as const,
  posts: (id: string) => ["admin-groups", "posts", id] as const,
  members: (id: string) => ["admin-groups", "members", id] as const,
  messages: (id: string) => ["admin-groups", "messages", id] as const,
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Lista paginada por cursor. Use `fetchNextPage`/`hasNextPage` p/ "carregar mais". */
export function useGroups(
  params: {
    status?: GroupStatusFilter;
    search?: string;
    enabled?: boolean;
  } = {},
) {
  const status = params.status ?? "active";
  const search = params.search ?? "";
  return useInfiniteQuery({
    queryKey: groupKeys.list(status, search),
    queryFn: ({ pageParam }) =>
      listGroups({
        status,
        search: search || undefined,
        cursor: pageParam,
        limit: LIST_PAGE_SIZE,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) =>
      last.meta.has_more ? last.meta.next_cursor : undefined,
    enabled: params.enabled ?? true,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });
}

export function useGroup(
  id: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: groupKeys.detail(id ?? ""),
    queryFn: () => getGroup(id as string),
    enabled: (options.enabled ?? true) && !!id,
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  });
}

/** Posts do grupo (moderação de conteúdo) — paginado por cursor. */
export function useGroupPosts(
  id: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  return useInfiniteQuery({
    queryKey: groupKeys.posts(id ?? ""),
    queryFn: ({ pageParam }) =>
      listGroupPosts(id as string, { cursor: pageParam, limit: POSTS_PAGE_SIZE }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) =>
      last.meta.has_more ? last.meta.next_cursor : undefined,
    enabled: (options.enabled ?? true) && !!id,
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Chat do grupo: a página mais nova primeiro e, com `fetchNextPage`, as mais antigas (cursor). Atualiza sozinho enquanto a
 * conversa está aberta.
 */
export function useGroupMessages(id: string | null | undefined) {
  return useInfiniteQuery({
    queryKey: groupKeys.messages(id ?? ""),
    queryFn: ({ pageParam }) => listGroupMessages(id as string, { cursor: pageParam, limit: 40 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.meta.has_more ? last.meta.next_cursor : undefined),
    enabled: !!id,
    refetchInterval: 15_000,
    refetchOnWindowFocus: false,
  });
}

export function useDeleteGroupMessage(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => deleteGroupMessage(id, messageId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupKeys.messages(id) }),
  });
}

// ---------------------------------------------------------------------------
// Mutations — CRUD
// ---------------------------------------------------------------------------

/**
 * Upload de imagem (deferido). Mesma rota serve capa do grupo (`cover_url`) e
 * imagem de post (`image_url`) — envie o arquivo e use a `url` retornada.
 */
/**
 * Upload do vídeo do post. Mutation separada da capa para o composer conseguir
 * mostrar "enviando vídeo..." (que demora bem mais) sem confundir com a imagem.
 */
export function useUploadGroupVideo() {
  return useMutation({
    mutationFn: (file: File) => uploadCommunityVideo(file),
  });
}

export function useUploadGroupCover() {
  return useMutation({
    mutationFn: (file: File) => uploadGroupCover(file),
  });
}

export function useCreateGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateGroupPayload) => createGroup(payload),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: groupKeys.all }),
  });
}

export function useUpdateGroup(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateGroupPayload) => updateGroup(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: groupKeys.all });
      queryClient.invalidateQueries({ queryKey: groupKeys.detail(id) });
    },
  });
}

export function useDeleteGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteGroup(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: groupKeys.all }),
  });
}

// ---------------------------------------------------------------------------
// Mutations — moderadores (§4.6)
// ---------------------------------------------------------------------------

export function useAddGroupModerator(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => addGroupModerator(id, userId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: groupKeys.detail(id) }),
  });
}

export function useRemoveGroupModerator(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => removeGroupModerator(id, userId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: groupKeys.detail(id) }),
  });
}

// ---------------------------------------------------------------------------
// Participantes: listar, adicionar criadores em lote e remover
// ---------------------------------------------------------------------------

export function useGroupMembers(id: string, params: { q?: string; page?: number }) {
  return useQuery({
    queryKey: [...groupKeys.members(id), params.q ?? "", params.page ?? 1],
    queryFn: () => listGroupMembers(id, { q: params.q || undefined, page: params.page ?? 1, per_page: 20 }),
    placeholderData: (previous) => previous,
  });
}

/** Mexer nos participantes muda a lista, a contagem do grupo e a lista de grupos. */
function useRefreshAfterMembers(id: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: groupKeys.members(id) });
    queryClient.invalidateQueries({ queryKey: groupKeys.detail(id) });
    queryClient.invalidateQueries({ queryKey: groupKeys.all });
  };
}

export function useAddGroupMembers(id: string) {
  const refresh = useRefreshAfterMembers(id);
  return useMutation({ mutationFn: (userIds: number[]) => addGroupMembersBulk(id, userIds), onSuccess: refresh });
}

export function useRemoveGroupMember(id: string) {
  const refresh = useRefreshAfterMembers(id);
  return useMutation({ mutationFn: (userId: number) => removeGroupMember(id, userId), onSuccess: refresh });
}

// ---------------------------------------------------------------------------
// Mutations — moderação de conteúdo (§4.7)
// ---------------------------------------------------------------------------

export function useDeleteGroupPost(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => deleteGroupPost(id, postId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: groupKeys.posts(id) });
      // posts_count muda → revalida lista/detalhe.
      queryClient.invalidateQueries({ queryKey: groupKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: groupKeys.all });
    },
  });
}

/**
 * Publica um conteúdo no grupo pelo backoffice (§4.7).
 *
 * Invalida a lista de posts (o novo item entra no topo) e detalhe/listagem,
 * porque `posts_count` muda.
 */
export function useCreateGroupPost(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateGroupPostPayload) => createGroupPost(id, payload),
    onSuccess: () => {
      // O que o admin escreve vai para o chat: a conversa mostra a mensagem nova na hora.
      queryClient.invalidateQueries({ queryKey: groupKeys.messages(id) });
      queryClient.invalidateQueries({ queryKey: groupKeys.posts(id) });
      queryClient.invalidateQueries({ queryKey: groupKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: groupKeys.all });
    },
  });
}
