/** Hooks React Query da equipe da comunidade (moderadores e contas oficiais) — escopo global (super-admin). */
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { communityPostKeys } from "@/hooks/use-community-posts";
import {
  createCommunityLabel,
  createPersona,
  deleteCommunityLabel,
  updateCommunityLabel,
  listCommunityLabels,
  listCommunityMembers,
  updateCommunityMember,
  updatePersona,
  type CommunityLabel,
  type CommunityMembersFilter,
  type CreatePersonaInput,
  type UpdateCommunityMemberInput,
  type UpdatePersonaInput,
} from "@/shared/services/community-members";

const PAGE_SIZE = 20;

export const communityMemberKeys = {
  all: ["admin-community-members"] as const,
  list: (filter: CommunityMembersFilter, q: string) => ["admin-community-members", "list", filter, q] as const,
};

/**
 * `enabled` (padrão: ligado) existe para quem só precisa da lista depois de uma ação — o seletor de
 * quem assina a publicação, que só consulta com o menu aberto. Sem isto, abrir o feed buscaria as
 * contas oficiais toda vez, para uma lista que quase nunca é aberta.
 */
export function useCommunityMembers(
  params: { filter: CommunityMembersFilter; q?: string },
  options: { enabled?: boolean } = {},
) {
  const q = params.q?.trim() ?? "";
  return useInfiniteQuery({
    enabled: options.enabled ?? true,
    queryKey: communityMemberKeys.list(params.filter, q),
    queryFn: ({ pageParam }) => listCommunityMembers({ filter: params.filter, q: q || undefined, page: pageParam, perPage: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.total_pages ? last.meta.page + 1 : undefined),
    placeholderData: keepPreviousData,
    staleTime: 15 * 1000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Personagem novo: nasce com selo, então entra na aba "Contas oficiais" e no menu de autor na
 * mesma hora. Invalida as duas coisas que o mostram.
 */
export function useCreatePersona() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePersonaInput) => createPersona(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: communityMemberKeys.all });
    },
  });
}

/**
 * Personagem editado. Invalida **as duas** listas, ao contrário da criação: o nome, o @, a foto e a
 * etiqueta aparecem na Equipe e também no autor de cada publicação, e o autor que vem no post é um
 * retrato gravado no momento da consulta, não uma referência viva. Sem a segunda invalidação, o
 * Feed continuaria assinando com o nome e a foto antigos depois de salvar.
 *
 * A criação não precisa disso porque um personagem recém-criado ainda não assina nada.
 */
export function useUpdatePersona() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdatePersonaInput }) => updatePersona(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: communityMemberKeys.all });
      void queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}

export const communityLabelKeys = { all: ["admin-community-labels"] as const };

/**
 * A API devolve as etiquetas por nome, e a lista não é paginada. Quando o cache é mexido à mão
 * (criar, renomear), reordenar aqui evita o pulo: sem isso a etiqueta nova fica no fim e muda de
 * lugar sozinha no primeiro recarregamento, como se a tela tivesse se mexido sem motivo.
 */
const byName = (labels: CommunityLabel[]) => [...labels].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

/**
 * As etiquetas cadastradas. Como a lista do seletor de autor, só busca quando alguém vai mesmo
 * escolher — o cadastro do personagem aberto —, não a cada abertura da Comunidade.
 */
export function useCommunityLabels(options: { enabled?: boolean } = {}) {
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: communityLabelKeys.all,
    queryFn: () => listCommunityLabels(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Etiqueta nova: entra na lista na mesma hora, pelo cache, e só depois o servidor é consultado de
 * novo. Esperar a ida ao servidor deixaria um instante em que a etiqueta recém-criada já está
 * escolhida mas ainda não existe na lista — e um seletor cujo valor não tem opção aparece vazio,
 * como se a criação não tivesse funcionado.
 */
export function useCreateCommunityLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, color }: { name: string; color?: string | null }) => createCommunityLabel(name, color),
    onSuccess: (created) => {
      queryClient.setQueryData<CommunityLabel[]>(communityLabelKeys.all, (old) =>
        old?.some((l) => l.id === created.id) ? old : byName([...(old ?? []), created]),
      );
      // Sem invalidar: a resposta do POST já É a etiqueta criada, com o id do servidor. Pedir a
      // lista de novo seria uma ida ao servidor para saber o que acabou de chegar — e, enquanto
      // ela não voltasse, a etiqueta escolhida sumiria do seletor.
    },
  });
}

/** Renomear: troca a etiqueta no lugar, pela mesma razão da criação — a resposta já é a nova. */
export function useUpdateCommunityLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; name: string; color?: string | null }) => updateCommunityLabel(id, patch),
    onSuccess: (saved) => {
      queryClient.setQueryData<CommunityLabel[]>(communityLabelKeys.all, (old) =>
        old && byName(old.map((l) => (l.id === saved.id ? saved : l))),
      );
      // O nome mudou no chip de quem usa a etiqueta: o feed, os comentários e a Equipe mostram
      // o nome, não o id, então o que está na tela ficou velho.
      void queryClient.invalidateQueries({ queryKey: communityMemberKeys.all });
      void queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}

/** Excluir: sai da lista, e quem usava deixa de mostrar o chip — por isso as duas invalidações. */
export function useDeleteCommunityLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteCommunityLabel(id),
    onSuccess: (_void, id) => {
      queryClient.setQueryData<CommunityLabel[]>(communityLabelKeys.all, (old) => old?.filter((l) => l.id !== id));
      void queryClient.invalidateQueries({ queryKey: communityMemberKeys.all });
      void queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}

export function useUpdateCommunityMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: UpdateCommunityMemberInput }) => updateCommunityMember(userId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: communityMemberKeys.all });
      // O selo aparece nos autores do Feed.
      void queryClient.invalidateQueries({ queryKey: communityPostKeys.all });
    },
  });
}
