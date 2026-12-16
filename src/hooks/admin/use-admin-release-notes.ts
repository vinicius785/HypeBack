/** Novidades do app: lista, opções do formulário, e criar, editar, publicar, despublicar e excluir. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { adminDelete, adminGet, adminPatchPlain, adminPostPlain } from "@/lib/admin/admin-client";
import type { ReleaseNote, ReleaseNoteBody, ReleaseNoteOptions } from "@/shared/release-notes.types";

const BASE = "/admin/release-notes";

export const releaseNoteKeys = {
  list: ["admin", "release-notes", "list"] as const,
  options: ["admin", "release-notes", "options"] as const,
};

export function useReleaseNotes() {
  return useQuery({
    queryKey: releaseNoteKeys.list,
    queryFn: ({ signal }) => adminGet<ReleaseNote[]>(BASE, undefined, { signal }),
    staleTime: 15_000,
  });
}

/** Chamada ao abrir o formulário: as categorias de item vêm da API. */
export function useReleaseNoteOptions(enabled = true) {
  return useQuery({
    queryKey: releaseNoteKeys.options,
    queryFn: ({ signal }) => adminGet<ReleaseNoteOptions>(`${BASE}/options`, undefined, { signal }),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useReleaseNoteMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: releaseNoteKeys.list });
  const path = (id: string) => `${BASE}/${encodeURIComponent(id)}`;
  return {
    create: useMutation<ReleaseNote, unknown, ReleaseNoteBody>({ mutationFn: (body) => adminPostPlain<ReleaseNote>(BASE, body), onSuccess: refresh }),
    update: useMutation<ReleaseNote, unknown, { id: string; body: ReleaseNoteBody }>({
      mutationFn: ({ id, body }) => adminPatchPlain<ReleaseNote>(path(id), body),
      onSuccess: refresh,
    }),
    publish: useMutation<ReleaseNote, unknown, string>({ mutationFn: (id) => adminPostPlain<ReleaseNote>(`${path(id)}/publish`, {}), onSuccess: refresh }),
    unpublish: useMutation<ReleaseNote, unknown, string>({ mutationFn: (id) => adminPostPlain<ReleaseNote>(`${path(id)}/unpublish`, {}), onSuccess: refresh }),
    remove: useMutation<void, unknown, string>({ mutationFn: (id) => adminDelete(path(id)), onSuccess: refresh }),
  };
}
