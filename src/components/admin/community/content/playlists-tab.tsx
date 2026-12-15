import { useState } from "react";

import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminSection,
  AdminSkeleton,
  adminErrorMessage,
  adminToast,
} from "@/components/admin/platform";
import { useCommunityPlaylists, usePlaylistMutations } from "@/hooks/admin/use-admin-community-playlists";
import type { CommunityPlaylist } from "@/shared/community-content.types";

import { PlaylistCard } from "./playlist-card";
import { PlaylistDialog } from "./playlist-dialog";
import { PlaylistLessonsDialog } from "./playlist-lessons-dialog";

import "@/styles/admin-community.css";

/**
 * Aba Playlists: as trilhas da aba Conteúdos do app.
 *
 * A trilha de cada playlist — as aulas de dentro, na ordem — fica no diálogo que a contagem de aulas abre.
 */
export function CommunityPlaylists() {
  const query = useCommunityPlaylists();
  const { update, remove, reorder } = usePlaylistMutations();
  const playlists = query.data ?? [];
  const [editing, setEditing] = useState<CommunityPlaylist | "new" | null>(null);
  const [trilha, setTrilha] = useState<CommunityPlaylist | null>(null);
  const [archiving, setArchiving] = useState<CommunityPlaylist | null>(null);
  const [deleting, setDeleting] = useState<CommunityPlaylist | null>(null);
  const [archiveError, setArchiveError] = useState<string | undefined>();
  const [deleteError, setDeleteError] = useState<string | undefined>();

  const confirmArchive = async () => {
    if (!archiving) return;
    setArchiveError(undefined);
    const voltando = !archiving.active;
    try {
      await update.mutateAsync({ id: archiving.id, body: { active: voltando } });
      adminToast.success(voltando ? "Playlist reativada." : "Playlist arquivada.");
      setArchiving(null);
    } catch (failure) {
      setArchiveError(adminErrorMessage(failure, voltando ? "Não foi possível reativar a playlist." : "Não foi possível arquivar a playlist."));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      await remove.mutateAsync(deleting.id);
      adminToast.success("Playlist excluída.");
      setDeleting(null);
    } catch (failure) {
      setDeleteError(adminErrorMessage(failure, "Não foi possível excluir a playlist."));
    }
  };

  /**
   * A API recebe a ordem final inteira, não o movimento: monta-se a lista nova e manda-se ela.
   *
   * Sem aviso de sucesso, ao contrário das outras ações desta tela: o resultado de mover é a própria lista
   * mudando de lugar, na frente de quem clicou. Um aviso por clique viraria ruído numa ação que se repete.
   */
  const move = async (from: number, to: number) => {
    if (to < 0 || to >= playlists.length) return;
    const ids = playlists.map((item) => item.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    try {
      await reorder.mutateAsync(ids);
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível mudar a ordem."));
    }
  };

  return (
    <>
      <AdminSection
        title="Playlists"
        description="Trilhas de aulas na aba Conteúdos do app. A mesma aula pode estar em mais de uma, e a ordem da fileira é a daqui."
        actions={
          <button type="button" className="btn adm-btn-sm" onClick={() => setEditing("new")}>
            Nova playlist
          </button>
        }
      >
        {query.isLoading ? (
          <div className="adm-lesson-grid" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <AdminSkeleton key={i} height={250} />
            ))}
          </div>
        ) : query.error ? (
          <AdminErrorState error={query.error} onRetry={() => void query.refetch()} retrying={query.isRefetching} compact />
        ) : playlists.length === 0 ? (
          <AdminEmptyState
            compact
            title="Nenhuma playlist criada"
            description="O app esconde a fileira de playlists até haver uma. Use “Nova playlist” para começar."
          />
        ) : (
          <ul className="adm-lesson-grid" aria-label="Playlists" aria-busy={reorder.isPending ? true : undefined}>
            {playlists.map((playlist, index) => (
              <PlaylistCard
                key={playlist.id}
                playlist={playlist}
                index={index}
                total={playlists.length}
                busy={reorder.isPending}
                onLessons={() => setTrilha(playlist)}
                onEdit={() => setEditing(playlist)}
                onArchive={() => (setArchiveError(undefined), setArchiving(playlist))}
                onDelete={() => (setDeleteError(undefined), setDeleting(playlist))}
                onMove={(to) => void move(index, to)}
              />
            ))}
          </ul>
        )}
      </AdminSection>

      {trilha ? <PlaylistLessonsDialog playlist={trilha} onClose={() => setTrilha(null)} /> : null}

      {editing ? <PlaylistDialog playlist={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}

      {/* Arquivar é reversível, então não é "danger": o tom vermelho é de coisa que não volta. */}
      <AdminConfirmDialog
        open={archiving !== null}
        eyebrow={archiving ? `Playlist · ${archiving.title}` : undefined}
        title={archiving?.active === false ? "Reativar esta playlist?" : "Arquivar esta playlist?"}
        description={
          archiving?.active === false
            ? "A playlist volta a aparecer no app, com as aulas que já tinha."
            : "A playlist sai do app e continua aqui, com as aulas que tem. Dá para reativar quando quiser."
        }
        reason={false}
        cancelLabel="Voltar"
        confirmLabel={archiving?.active === false ? "Reativar" : "Arquivar"}
        pending={update.isPending}
        pendingLabel={archiving?.active === false ? "Reativando…" : "Arquivando…"}
        error={archiveError}
        onConfirm={() => void confirmArchive()}
        onClose={() => setArchiving(null)}
      />

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Playlist · ${deleting.title}` : undefined}
        title="Excluir esta playlist?"
        description="A playlist some do app e daqui. As aulas NÃO são excluídas: continuam na aba Aulas e nas outras playlists. Não dá para desfazer — para tirar do app sem perder a trilha, use Arquivar."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir playlist"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
