import { useMemo } from "react";

import {
  AdminDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminSkeleton,
  adminErrorMessage,
  adminToast,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useCommunityLessons } from "@/hooks/admin/use-admin-community-content";
import { usePlaylistLessonMutations, usePlaylistLessons } from "@/hooks/admin/use-admin-community-playlists";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityPlaylist } from "@/shared/community-content.types";

import "@/styles/admin-community.css";

function thumb(url: string | null): string | undefined {
  return url ? (url.startsWith("/") ? getUploadUrl(url) : url) : undefined;
}

/**
 * A trilha de uma playlist: as aulas que estão nela, na ordem, e as que podem entrar.
 *
 * A ordem é a da LIGAÇÃO, não da aula: a mesma aula pode estar em várias playlists, com posição diferente em cada
 * uma, e mexer aqui não mexe nas outras. Tirar a aula da playlist é "Remover" — ela continua existindo na aba
 * Aulas. Excluir aula é outra ação, noutro lugar.
 *
 * Audiência e desbloqueios não aparecem aqui: a rota não os traz, e inventá-los na tela seria mentira.
 */
export function PlaylistLessonsDialog({ playlist, onClose }: { playlist: CommunityPlaylist; onClose: () => void }) {
  const trilha = usePlaylistLessons(playlist.id);
  const catalogo = useCommunityLessons();
  const { add, remove, reorder } = usePlaylistLessonMutations(playlist.id);
  const aulas = useMemo(() => trilha.data?.data ?? [], [trilha.data]);
  const ocupado = add.isPending || remove.isPending || reorder.isPending;

  /** O que ainda pode entrar: o catálogo menos quem já está na trilha. */
  const disponiveis = useMemo(() => {
    const dentro = new Set(aulas.map((aula) => aula.id));
    return (catalogo.data?.data ?? []).filter((aula) => !dentro.has(aula.id));
  }, [catalogo.data, aulas]);

  const mover = async (from: number, to: number) => {
    if (to < 0 || to >= aulas.length) return;
    const ids = aulas.map((aula) => aula.id);
    const [movida] = ids.splice(from, 1);
    ids.splice(to, 0, movida);
    try {
      await reorder.mutateAsync(ids);
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível mudar a ordem das aulas."));
    }
  };

  const por = async (lessonId: string, titulo: string) => {
    try {
      await add.mutateAsync(lessonId);
      adminToast.success(`“${titulo}” entrou na playlist.`);
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível pôr a aula na playlist."));
    }
  };

  const tirar = async (lessonId: string, titulo: string) => {
    try {
      await remove.mutateAsync(lessonId);
      adminToast.success(`“${titulo}” saiu da playlist. A aula continua na aba Aulas.`);
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível tirar a aula da playlist."));
    }
  };

  return (
    <AdminDialog
      open
      size="lg"
      title={`Aulas de “${playlist.title}”`}
      description="A ordem daqui é a ordem no app. A mesma aula pode estar em outras playlists, com outra ordem."
      busy={ocupado}
      onClose={onClose}
      footer={
        <button type="button" className="btn out" onClick={onClose}>
          Fechar
        </button>
      }
    >
      <div className="adm-plist-trilha">
        <section>
          <h3 className="adm-plist-h">Na playlist</h3>
          {trilha.isLoading ? (
            <div aria-hidden="true">
              <AdminSkeleton height={64} />
            </div>
          ) : trilha.error ? (
            <AdminErrorState compact error={trilha.error} onRetry={() => void trilha.refetch()} retrying={trilha.isRefetching} />
          ) : aulas.length === 0 ? (
            <AdminEmptyState compact title="Nenhuma aula na playlist" description="Escolha abaixo a primeira aula da trilha." />
          ) : (
            <ul className="adm-plist-trilha-l" aria-label="Aulas da playlist" aria-busy={ocupado ? true : undefined}>
              {aulas.map((aula, index) => {
                const capa = thumb(aula.thumbnail_url);
                return (
                  <li key={aula.id}>
                    <span className="adm-plist-n">{index + 1}</span>
                    {capa ? <img src={capa} alt="" loading="lazy" /> : <I n="video" cls="sm" />}
                    <span className="adm-plist-t">{aula.title}</span>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      aria-label={`Mover “${aula.title}” para cima`}
                      disabled={ocupado || index === 0}
                      onClick={() => void mover(index, index - 1)}
                    >
                      <I n="arrup" cls="sm" />
                    </button>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      aria-label={`Mover “${aula.title}” para baixo`}
                      disabled={ocupado || index === aulas.length - 1}
                      onClick={() => void mover(index, index + 1)}
                    >
                      <I n="arrdown" cls="sm" />
                    </button>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      aria-label={`Remover “${aula.title}” da playlist`}
                      disabled={ocupado}
                      onClick={() => void tirar(aula.id, aula.title)}
                    >
                      <I n="x" cls="sm" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h3 className="adm-plist-h">Pôr na playlist</h3>
          {catalogo.isLoading ? (
            <div aria-hidden="true">
              <AdminSkeleton height={64} />
            </div>
          ) : catalogo.error ? (
            <AdminErrorState compact error={catalogo.error} onRetry={() => void catalogo.refetch()} retrying={catalogo.isRefetching} />
          ) : disponiveis.length === 0 ? (
            <AdminEmptyState
              compact
              title={aulas.length > 0 ? "Todas as aulas já estão nesta playlist" : "Nenhuma aula cadastrada"}
              description={aulas.length > 0 ? "Crie uma aula na aba Aulas para pôr mais." : "Crie a primeira aula na aba Aulas."}
            />
          ) : (
            <ul className="adm-plist-trilha-l" aria-label="Aulas que podem entrar">
              {disponiveis.map((aula) => {
                const capa = thumb(aula.thumbnail_url);
                return (
                  <li key={aula.id}>
                    {capa ? <img src={capa} alt="" loading="lazy" /> : <I n="video" cls="sm" />}
                    <span className="adm-plist-t">{aula.title}</span>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      aria-label={`Pôr “${aula.title}” na playlist`}
                      disabled={ocupado}
                      onClick={() => void por(aula.id, aula.title)}
                    >
                      <I n="plus" cls="sm" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </AdminDialog>
  );
}
