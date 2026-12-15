import { useEffect, useMemo, useRef, useState } from "react";

import {
  AdminDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminSearchInput,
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
 *
 * O número da linha é `index + 1`, não o `position` do servidor: depois de remoções o `position` pode ter buracos,
 * e quem lê quer 1, 2, 3. A ordem vem pronta da rota.
 */
export function PlaylistLessonsDialog({ playlist, onClose }: { playlist: CommunityPlaylist; onClose: () => void }) {
  const trilha = usePlaylistLessons(playlist.id);
  const catalogo = useCommunityLessons();
  const { add, remove, reorder } = usePlaylistLessonMutations(playlist.id);
  const aulas = useMemo(() => trilha.data?.data ?? [], [trilha.data]);
  const ocupado = add.isPending || remove.isPending || reorder.isPending;
  const [busca, setBusca] = useState("");

  const corpo = useRef<HTMLDivElement>(null);
  const cabeca = useRef<HTMLHeadingElement>(null);
  const foco = useRef<string | null>(null);

  /**
   * Toda ação desabilita os botões enquanto grava, e o botão apertado leva o foco junto para o nada. Depois de
   * gravar devolvemos o foco: ao mesmo botão, senão a outro da mesma linha (chegou na ponta), senão ao primeiro
   * que sobrou (a aula saiu da lista), senão ao título da seção — que nunca some.
   */
  useEffect(() => {
    if (ocupado) return;
    const marca = foco.current;
    if (!marca) return;
    foco.current = null;
    const raiz = corpo.current;
    if (!raiz) return;
    const id = marca.slice(marca.indexOf(":"));
    for (const seletor of [`[data-foco="${marca}"]`, `[data-foco$="${id}"]`, "[data-foco]"]) {
      const achado = Array.from(raiz.querySelectorAll<HTMLButtonElement>(seletor)).find((botao) => !botao.disabled);
      if (achado) {
        achado.focus();
        return;
      }
    }
    cabeca.current?.focus();
  }, [ocupado, aulas]);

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

  const por = async (lessonId: string) => {
    try {
      await add.mutateAsync(lessonId);
      adminToast.success("Aula posta na playlist.");
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível pôr a aula na playlist."));
    }
  };

  const tirar = async (lessonId: string) => {
    try {
      await remove.mutateAsync(lessonId);
      // O aviso diz o que Remover faz e o que NÃO faz: é a diferença entre esta ação e Excluir.
      adminToast.success("Aula removida da playlist — ela continua na aba Aulas.");
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível tirar a aula da playlist."));
    }
  };

  /** O que ainda pode entrar: o catálogo menos quem já está na trilha, filtrado pela busca. */
  const disponiveis = useMemo(() => {
    const dentro = new Set(aulas.map((aula) => aula.id));
    const termo = busca.trim().toLowerCase();
    return (catalogo.data?.data ?? []).filter((aula) => !dentro.has(aula.id) && (termo === "" || aula.title.toLowerCase().includes(termo)));
  }, [catalogo.data, aulas, busca]);

  return (
    <AdminDialog
      open
      size="lg"
      title={`Aulas de “${playlist.title}”`}
      description="A ordem daqui é a ordem no app. A mesma aula pode estar em outras playlists, com outra ordem."
      busy={ocupado}
      onClose={onClose}
      footer={
        <button type="button" className="btn out" disabled={ocupado} onClick={onClose}>
          Fechar
        </button>
      }
    >
      <div className="adm-plist-trilha" ref={corpo}>
        <section>
          <h3 className="adm-plist-h" ref={cabeca} tabIndex={-1}>
            Na playlist
          </h3>
          {trilha.isLoading ? (
            <AdminListSkeleton rows={3} ariaLabel="Carregando as aulas da playlist…" />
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
                      data-foco={`cima:${aula.id}`}
                      aria-label={`Mover “${aula.title}” para cima`}
                      disabled={ocupado || index === 0}
                      onClick={() => ((foco.current = `cima:${aula.id}`), void mover(index, index - 1))}
                    >
                      <I n="arrup" cls="sm" />
                    </button>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      data-foco={`baixo:${aula.id}`}
                      aria-label={`Mover “${aula.title}” para baixo`}
                      disabled={ocupado || index === aulas.length - 1}
                      onClick={() => ((foco.current = `baixo:${aula.id}`), void mover(index, index + 1))}
                    >
                      <I n="arrdown" cls="sm" />
                    </button>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      data-foco={`tirar:${aula.id}`}
                      aria-label={`Remover “${aula.title}” da playlist`}
                      disabled={ocupado}
                      onClick={() => ((foco.current = `tirar:${aula.id}`), void tirar(aula.id))}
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
          {/* A lista de aulas do Admin vem inteira, até 200 e sem paginação: não há "carregar mais" a fazer, mas
              há o que buscar — 200 linhas dentro de um diálogo não se varrem com o olho. */}
          <AdminSearchInput value={busca} onSearch={(valor) => setBusca(valor.trim())} placeholder="Buscar pelo título" label="Buscar aulas" />
          {catalogo.isLoading ? (
            <AdminListSkeleton rows={3} ariaLabel="Carregando as aulas…" />
          ) : catalogo.error ? (
            <AdminErrorState compact error={catalogo.error} onRetry={() => void catalogo.refetch()} retrying={catalogo.isRefetching} />
          ) : disponiveis.length === 0 ? (
            <AdminEmptyState
              compact
              title={busca.trim() !== "" ? "Nenhuma aula com esse título" : aulas.length > 0 ? "Todas as aulas já estão nesta playlist" : "Nenhuma aula cadastrada"}
              description={
                busca.trim() !== ""
                  ? "Tente outra busca."
                  : aulas.length > 0
                    ? "Crie uma aula na aba Aulas para pôr mais."
                    : "Crie a primeira aula na aba Aulas."
              }
            />
          ) : (
            <ul className="adm-plist-trilha-l" data-plain="true" aria-label="Aulas que podem entrar" aria-busy={ocupado ? true : undefined}>
              {disponiveis.map((aula) => {
                const capa = thumb(aula.thumbnail_url);
                return (
                  <li key={aula.id}>
                    {capa ? <img src={capa} alt="" loading="lazy" /> : <I n="video" cls="sm" />}
                    <span className="adm-plist-t">{aula.title}</span>
                    <button
                      type="button"
                      className="adm-iconbtn"
                      data-foco={`por:${aula.id}`}
                      aria-label={`Pôr “${aula.title}” na playlist`}
                      disabled={ocupado}
                      onClick={() => ((foco.current = `por:${aula.id}`), void por(aula.id))}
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
