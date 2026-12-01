import { useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import { getUploadUrl } from "@/lib/utils/api";

import { AttachTray, EXTRAS_SOON, FILE_LIMIT, LIVE_CHAT_EXTRAS_ENABLED, LivePollCard, PollBuilder, useFilePicker, validateChatFile, type LivePoll, type NewPoll } from "@/components/lives/live-chat-extras";
import { Av, I } from "@/components/prototype/ui";
import type { LiveChatAttachment, LiveComment } from "@/shared/types";

/** Formata ISO → "18:32" (hora local). */
function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

interface LiveChatProps {
  comments: LiveComment[];
  /** Sala ainda não está no ar (não há chat). */
  idle?: boolean;
  /** Texto do estado ocioso (padrão: chat aparece quando a live começar). */
  idleText?: string;
  connected?: boolean;
  onSend?: (content: string, attachment?: LiveChatAttachment) => boolean;
  /** Sobe o arquivo escolhido e devolve o anexo para ir no comentário. */
  onUpload?: (file: File) => Promise<LiveChatAttachment>;
  /** Enquetes da live (vêm da API quando existir). */
  polls?: LivePoll[];
  onCreatePoll?: (poll: NewPoll) => void;
  onClosePoll?: (pollId: string) => void;
  /** Mostra o compositor mesmo sem a live no ar (campo de texto desativado). */
  showComposer?: boolean;
}

export function LiveChat({ comments, idle, idleText, connected = false, onSend, onUpload, polls = [], onCreatePoll, onClosePoll, showComposer }: LiveChatProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [building, setBuilding] = useState(false);
  const picker = useFilePicker((picked) => {
    const accepted: File[] = [];
    for (const file of picked) {
      const problem = validateChatFile(file);
      if (problem) toast.error(problem);
      else accepted.push(file);
    }
    setFiles((current) => {
      const next = [...current, ...accepted];
      if (next.length > FILE_LIMIT) toast.error(`Um arquivo por mensagem.`);
      return next.slice(0, FILE_LIMIT);
    });
  });

  // Auto-scroll para a mensagem mais recente.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments.length]);

  const [sending, setSending] = useState(false);
  const send = async () => {
    if (files.length === 0) {
      if (onSend?.(draft)) setDraft("");
      return;
    }
    if (!onUpload || !onSend) return;
    setSending(true);
    try {
      const attachment = await onUpload(files[0]);
      if (onSend(draft, attachment)) {
        setDraft("");
        setFiles([]);
      } else {
        toast.error("Não foi possível enviar agora. Tente de novo.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar o arquivo.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="lvs-c">
      <div className="lvs-ch" ref={listRef}>
        {polls.map((poll) => (
          <LivePollCard key={poll.id} poll={poll} onClose={onClosePoll ? () => onClosePoll(poll.id) : undefined} />
        ))}
        {idle ? (
          <div className="lvs-sy">{idleText ?? "O chat aparece aqui quando a live começar."}</div>
        ) : comments.length === 0 ? (
          <div className="lvs-sy">
            Ainda sem mensagens. Os comentários aparecem aqui em tempo real.
          </div>
        ) : (
          comments.map((c) => (
            <div className="lvs-ms" key={c.id}>
              <Av name={c.author.name} src={c.author.avatar_url ?? undefined} size={30} />
              <div title={`${formatTime(c.created_at)} · ${new Date(c.created_at).toLocaleString("pt-BR")}`}>
                <b>{c.author.name}</b>
                {c.content ? <p>{c.content}</p> : null}
                {(c.attachments ?? []).map((file) =>
                  file.type === "image" ? (
                    <a key={file.url} className="lch-att img" href={getUploadUrl(file.url)} target="_blank" rel="noreferrer" aria-label={`Abrir ${file.name}`}>
                      <img src={getUploadUrl(file.url)} alt={file.name} loading="lazy" />
                    </a>
                  ) : (
                    <a key={file.url} className="lch-att" href={getUploadUrl(file.url)} target="_blank" rel="noreferrer">
                      <I n="file" cls="sm" />
                      <span>{file.name}</span>
                    </a>
                  ),
                )}
              </div>
            </div>
          ))
        )}
      </div>
      {building ? (
        <PollBuilder
          onClose={() => setBuilding(false)}
          onSubmit={
            onCreatePoll
              ? (poll) => {
                  onCreatePoll(poll);
                  setBuilding(false);
                }
              : undefined
          }
        />
      ) : null}
      {(!idle && onSend) || showComposer ? (
        <form
          className="lch-comp"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <AttachTray files={files} onRemove={(index) => setFiles((current) => current.filter((_, i) => i !== index))} />
          {files.length > 0 && !LIVE_CHAT_EXTRAS_ENABLED ? <p className="lch-soon">{EXTRAS_SOON}</p> : null}
          <div className="lch-row">
            <input
              id="live-chat-message"
              aria-label="Mensagem no chat da live"
              maxLength={200}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={idle ? "O chat abre quando a live começar" : connected ? "Escreva uma mensagem" : "Reconectando ao chat…"}
              disabled={idle || !connected}
              autoComplete="off"
            />
            {draft.length > 140 ? <small className="lch-count">{draft.length}/200</small> : null}
          </div>
          <div className="lch-tools">
            <button type="button" className="lch-tool" onClick={picker.open} disabled={idle || !connected} title={idle ? "Só com a live no ar" : "Anexar arquivo (imagem ou PDF)"}>
              <I n="paperclip" cls="sm" />
              Anexar
            </button>
            <button type="button" className={`lch-tool${building ? " on" : ""}`} onClick={() => setBuilding((open) => !open)} disabled={idle || !connected} aria-pressed={building} title={idle ? "Só com a live no ar" : "Abrir uma enquete"}>
              <I n="chart" cls="sm" />
              Enquete
            </button>
            <button type="submit" className="ch-send lch-send" aria-label="Enviar mensagem" disabled={idle || !connected || sending || (files.length === 0 && draft.trim().length === 0)}>
              <I n="send" cls="sm" />
            </button>
          </div>
          {picker.input}
        </form>
      ) : null}
    </div>
  );
}
