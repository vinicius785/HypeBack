import { useEffect, useRef, type ReactNode } from "react";

import { chatDay, chatTime, PdfView, PhotoView, renderChatContent } from "@/components/groups/chat-parts";
import { I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";

import type { ChatMessage } from "./chat-message";

function fullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export interface GroupChatFeedProps {
  /** Da mais antiga para a mais nova (a última fica embaixo). */
  messages: readonly ChatMessage[];
  loading: boolean;
  /** Texto do erro ao carregar a conversa (substitui a lista). */
  error?: string | null;
  /** Há mensagens anteriores a carregar (cursor). */
  hasMore: boolean;
  loadingMore: boolean;
  /** Erro ao carregar as anteriores: o botão vira "Tentar de novo". */
  loadMoreError?: string | null;
  onLoadMore: () => void;
  /** Com ele, cada mensagem ganha a lixeira (moderação). */
  onDelete?: (message: ChatMessage) => void;
  /** Texto do vazio. */
  emptyHint?: ReactNode;
}

/**
 * A lista de mensagens de um grupo: dias separados, bolhas (as de quem está logado à direita), foto, vídeo e PDF, o histórico
 * inteiro (as anteriores carregam ao chegar no topo ou pelo botão, sem pular a leitura) e a rolagem até a última mensagem nova
 * só quando a pessoa já estava no fim. Igual nos grupos de campanha e nos do Admin.
 */
export function GroupChatFeed({ messages, loading, error, hasMore, loadingMore, loadMoreError, onLoadMore, onDelete, emptyHint }: GroupChatFeedProps) {
  const feedRef = useRef<HTMLDivElement>(null);
  const prependHeight = useRef<number | null>(null);
  const stuckToBottom = useRef(true);

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    if (prependHeight.current !== null) {
      // Chegaram mensagens ANTIGAS no topo: mantém na tela o que a pessoa lia em vez de pular para o fim.
      feed.scrollTop += feed.scrollHeight - prependHeight.current;
      prependHeight.current = null;
      return;
    }
    if (stuckToBottom.current) feed.scrollTop = feed.scrollHeight;
  }, [messages.length]);

  const loadOlder = () => {
    if (!hasMore || loadingMore) return;
    prependHeight.current = feedRef.current?.scrollHeight ?? null;
    onLoadMore();
  };

  let body: ReactNode;
  if (loading) {
    body = <p className="gchat-st">Carregando mensagens…</p>;
  } else if (error) {
    body = <p className="gchat-st">{error}</p>;
  } else if (messages.length === 0) {
    body = (
      <div className="gchat-empty">
        <span>
          <I n="msg" />
        </span>
        <b>Nenhuma mensagem ainda</b>
        <small>{emptyHint ?? "Avisos, regras, fotos e PDFs que você enviar aqui chegam a todos os participantes do grupo."}</small>
      </div>
    );
  } else {
    body = (
      <>
        {hasMore || loadMoreError ? (
          <div className="gchat-more">
            <button type="button" disabled={loadingMore} onClick={loadOlder}>
              {loadingMore ? "Carregando…" : loadMoreError ? "Tentar de novo" : "Carregar mensagens anteriores"}
            </button>
            {loadMoreError ? <small role="alert">{loadMoreError}</small> : null}
          </div>
        ) : (
          <p className="gchat-start">Início da conversa</p>
        )}
        {messages.map((m, i) => {
          const day = chatDay(m.createdAt);
          const newDay = i === 0 || chatDay(messages[i - 1].createdAt) !== day;
          const video = getUploadUrl(m.videoUrl ?? undefined);
          const poster = getUploadUrl(m.videoPosterUrl ?? undefined);
          const hasMedia = Boolean(m.imageUrl) || Boolean(video) || m.documents.length > 0;
          return (
            <div key={m.id} className="gmsg-w">
              {newDay ? <p className="gday">{day}</p> : null}
              <div className={`gmsg${m.mine ? " mine" : ""}`}>
                <div className={`gmsg-b${hasMedia ? " has-att" : ""}`}>
                  {video ? (
                    <video className="gmsg-v" src={video} poster={poster} controls playsInline preload={poster ? "none" : "metadata"} aria-label={`Vídeo de ${m.author.name}`} />
                  ) : null}
                  {m.imageUrl || m.documents.length > 0 ? (
                    <div className={`gatt n${m.imageUrl ? 1 : 2}`}>
                      {m.imageUrl ? <PhotoView url={m.imageUrl} /> : null}
                      {m.documents.map((url, n) => (
                        <PdfView key={url} url={url} index={n + 1} total={m.documents.length} />
                      ))}
                    </div>
                  ) : null}
                  {m.text ? <div className="gmsg-t">{renderChatContent(m.text)}</div> : null}
                </div>
                <small title={fullDate(m.createdAt)}>
                  {m.author.name} · {chatTime(m.createdAt)}
                  {m.mine ? " · Você" : ""}
                  {onDelete ? (
                    <button type="button" className="gmsg-x" aria-label={`Apagar a mensagem de ${m.author.name}`} onClick={() => onDelete(m)}>
                      <I n="trash" cls="sm" />
                    </button>
                  ) : null}
                </small>
              </div>
            </div>
          );
        })}
      </>
    );
  }

  return (
    <div
      className="gchat-feed"
      ref={feedRef}
      role="log"
      aria-live="polite"
      aria-label="Mensagens do grupo"
      onScroll={(event) => {
        const feed = event.currentTarget;
        stuckToBottom.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
        // Chegou ao topo: carrega as anteriores sem a pessoa precisar clicar (com erro, só pelo botão).
        if (feed.scrollTop < 40 && !loadMoreError) loadOlder();
      }}
    >
      {body}
    </div>
  );
}
