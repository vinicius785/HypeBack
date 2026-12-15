/**
 * Playlists de aulas (`/admin/community/playlists`). A capa sobe pelas rotas de upload da Comunidade, como nas aulas:
 * aqui só se guarda o endereço devolvido. Sem paginação — o servidor manda até 200, em ordem.
 *
 * A reordenação manda a ORDEM FINAL INTEIRA, não um movimento. É o que a API espera, e um id que não existe derruba
 * a operação toda: ordem pela metade é pior que ordem antiga.
 *
 * As aulas DE DENTRO de uma playlist têm rota própria de leitura, e as três de escrita (pôr, tirar, reordenar)
 * invalidam as DUAS listas: a trilha, que mudou, e a lista de playlists, onde o `lessons_count` acabou de mudar
 * junto. Sem isso o cartão continuaria dizendo "3 aulas" depois de a quarta entrar.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { adminDelete, adminGet, adminGetEnvelope, adminPatchPlain, adminPostPlain } from "@/lib/admin/admin-client";
import type {
  CommunityPlaylist,
  CommunityPlaylistBody,
  CommunityPlaylistLesson,
  CommunityPlaylistLessonsMeta,
} from "@/shared/community-content.types";

const PLAYLISTS = "/admin/community/playlists";

export const communityPlaylistKeys = {
  all: ["admin", "community-content", "playlists"] as const,
  lessons: (id: string) => ["admin", "community-content", "playlists", id, "lessons"] as const,
};

export function useCommunityPlaylists() {
  return useQuery({
    queryKey: communityPlaylistKeys.all,
    queryFn: ({ signal }) => adminGet<CommunityPlaylist[]>(PLAYLISTS, undefined, { signal }),
    staleTime: 15_000,
  });
}

export function usePlaylistMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: communityPlaylistKeys.all });
  return {
    create: useMutation<CommunityPlaylist, unknown, CommunityPlaylistBody>({
      mutationFn: (body) => adminPostPlain<CommunityPlaylist>(PLAYLISTS, body),
      onSuccess: refresh,
    }),
    update: useMutation<CommunityPlaylist, unknown, { id: string; body: Partial<CommunityPlaylistBody> }>({
      mutationFn: ({ id, body }) => adminPatchPlain<CommunityPlaylist>(`${PLAYLISTS}/${encodeURIComponent(id)}`, body),
      onSuccess: refresh,
    }),
    remove: useMutation<void, unknown, string>({
      mutationFn: (id) => adminDelete(`${PLAYLISTS}/${encodeURIComponent(id)}`),
      onSuccess: refresh,
    }),
    /** A fileira inteira, na ordem final. */
    reorder: useMutation<void, unknown, string[]>({
      mutationFn: (ids) => adminPatchPlain<void>(`${PLAYLISTS}/reorder`, { ids }),
      onSuccess: refresh,
    }),
  };
}

/** A trilha de uma playlist, na ordem da ligação. Aula excluída não vem — é o que casa com o `lessons_count`. */
export function usePlaylistLessons(playlistId: string | undefined) {
  return useQuery({
    queryKey: communityPlaylistKeys.lessons(playlistId ?? ""),
    queryFn: ({ signal }) =>
      adminGetEnvelope<CommunityPlaylistLesson[], CommunityPlaylistLessonsMeta>(
        `${PLAYLISTS}/${encodeURIComponent(playlistId ?? "")}/lessons`,
        undefined,
        { signal },
      ),
    enabled: !!playlistId,
    staleTime: 15_000,
  });
}

/** Pôr, tirar e ordenar as aulas de UMA playlist. */
export function usePlaylistLessonMutations(playlistId: string) {
  const queryClient = useQueryClient();
  const base = `${PLAYLISTS}/${encodeURIComponent(playlistId)}/lessons`;
  const refresh = async () => {
    // A trilha mudou, e com ela o `lessons_count` que o cartão da lista mostra.
    await queryClient.invalidateQueries({ queryKey: communityPlaylistKeys.lessons(playlistId) });
    await queryClient.invalidateQueries({ queryKey: communityPlaylistKeys.all });
  };
  return {
    add: useMutation<void, unknown, string>({
      mutationFn: (lessonId) => adminPostPlain<void>(base, { lesson_id: lessonId }),
      onSuccess: refresh,
    }),
    remove: useMutation<void, unknown, string>({
      mutationFn: (lessonId) => adminDelete(`${base}/${encodeURIComponent(lessonId)}`),
      onSuccess: refresh,
    }),
    /** A ordem final inteira das aulas desta playlist, como na fileira. */
    reorder: useMutation<void, unknown, string[]>({
      mutationFn: (lessonIds) => adminPatchPlain<void>(`${base}/reorder`, { lesson_ids: lessonIds }),
      onSuccess: refresh,
    }),
  };
}
