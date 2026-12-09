import { useEffect, useRef, useState, type KeyboardEvent, useId } from "react";
import { toast } from "sonner";

import { I } from "@/components/prototype/ui";
import {
  TEAM_CHAT_MAX_ATTACHMENTS,
  TEAM_CHAT_MAX_FILE_BYTES,
  type TeamChatAttachment,
} from "@/shared/services/team-chat";
import { formatFileSize, isImageMime } from "@/components/team-chat/format";

import { canAutoFocus } from "./focus";

interface DraftAttachment {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "done" | "error";
  attachment?: TeamChatAttachment;
  /** Miniatura local (imagem) enquanto sobe; liberada ao remover ou enviar. */
  previewUrl?: string;
}

export interface ChatComposerProps {
  /** Muda ao trocar de conversa: devolve o foco ao campo. */
  conversationId: string;
  /** Sobe um arquivo escolhido; o resultado entra na mensagem. Ausente = conversa sem anexos (some o clipe). */
  upload?: (file: File) => Promise<TeamChatAttachment>;
  /** Texto do campo vazio (padrão: "Escreva uma mensagem"). */
  placeholder?: string;
  maxBody: number;
  /** Há um envio em andamento (mostra o estado no botão). */
  sending?: boolean;
  /** Erro do último envio, junto do campo. */
  error?: string | null;
  /** Motivo de a escrita estar barrada (workspace arquivado/suspenso/excluído); `null` = livre. */
  blockedReason: string | null;
  onSend: (input: { body: string; attachments: TeamChatAttachment[] }) => void;
}

let draftCounter = 0;

function makePreview(file: File): string | undefined {
  if (
    !isImageMime(file.type) ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  )
    return undefined;
  try {
    return URL.createObjectURL(file);
  } catch {
    return undefined;
  }
}

function revoke(url?: string) {
  if (url && typeof URL.revokeObjectURL === "function")
    URL.revokeObjectURL(url);
}

/** Campo de texto (Enter envia, Shift+Enter quebra linha) com anexos que sobem assim que são escolhidos. */
export function ChatComposer({
  conversationId,
  upload,
  maxBody,
  placeholder,
  sending = false,
  error = null,
  blockedReason,
  onSend,
}: ChatComposerProps) {
  /**
   * O id tem que ser único por instância: a Comunidade desenha vários composers ao mesmo tempo
   * (a caixa de publicar, a de comentar e a de responder, e um painel por publicação aberta).
   * Com um id fixo, do segundo em diante o `aria-describedby` apontava para a dica do primeiro —
   * HTML inválido e a dica errada para todos menos um.
   */
  const hintId = useId();
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<DraftAttachment[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const disabled = blockedReason !== null;

  // Foco no campo ao abrir a conversa, só em tela grande com mouse: no celular abriria o teclado na hora e empurraria o
  // cabeçalho (e o botão de voltar) para fora da tela.
  useEffect(() => {
    if (canAutoFocus()) inputRef.current?.focus();
  }, [conversationId]);

  // Sair da conversa solta as miniaturas locais.
  useEffect(
    () => () => {
      for (const d of draftsRef.current) revoke(d.previewUrl);
    },
    [],
  );

  const resize = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const uploading = drafts.some((d) => d.status === "uploading");
  const ready = drafts.filter((d) => d.status === "done" && d.attachment);
  const canSend =
    !disabled &&
    !uploading &&
    !sending &&
    (text.trim() !== "" || ready.length > 0);

  const submit = () => {
    if (!canSend) return;
    onSend({
      body: text.trim(),
      attachments: ready.map((d) => d.attachment as TeamChatAttachment),
    });
    for (const d of drafts) revoke(d.previewUrl);
    setDrafts([]);
    setText("");
    requestAnimationFrame(() => {
      resize();
      inputRef.current?.focus();
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    submit();
  };

  const addFiles = (files: FileList | null) => {
    if (!files || disabled || !upload) return;
    const room = TEAM_CHAT_MAX_ATTACHMENTS - draftsRef.current.length;
    const picked = Array.from(files);
    if (picked.length > room)
      toast.error(
        `Você pode anexar até ${TEAM_CHAT_MAX_ATTACHMENTS} arquivos por mensagem.`,
      );
    for (const file of picked.slice(0, Math.max(0, room))) {
      if (file.size > TEAM_CHAT_MAX_FILE_BYTES) {
        toast.error(
          `${file.name} passa de ${formatFileSize(TEAM_CHAT_MAX_FILE_BYTES)}.`,
        );
        continue;
      }
      const id = `d${++draftCounter}`;
      setDrafts((cur) => [
        ...cur,
        {
          id,
          name: file.name,
          size: file.size,
          status: "uploading",
          previewUrl: makePreview(file),
        },
      ]);
      upload(file)
        .then((attachment) =>
          setDrafts((cur) =>
            cur.map((d) =>
              d.id === id ? { ...d, status: "done", attachment } : d,
            ),
          ),
        )
        .catch((error: unknown) => {
          setDrafts((cur) =>
            cur.map((d) => (d.id === id ? { ...d, status: "error" } : d)),
          );
          toast.error(
            error instanceof Error && error.message
              ? error.message
              : "Não foi possível enviar o anexo.",
          );
        });
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const removeDraft = (id: string) => {
    const d = draftsRef.current.find((x) => x.id === id);
    revoke(d?.previewUrl);
    setDrafts((cur) => cur.filter((x) => x.id !== id));
  };

  const nearLimit = text.length >= maxBody * 0.9;

  return (
    <div className="ch-f tc-f">
      {blockedReason && (
        <p className="tc-block" role="status">
          <I n="lock" cls="sm" />
          {blockedReason}
        </p>
      )}
      {error && (
        <p className="tc-block cx-ferr" role="alert">
          <I n="alert" cls="sm" />
          {error}
        </p>
      )}
      {drafts.length > 0 && (
        <ul className="tc-drafts" role="list" aria-label="Anexos da mensagem">
          {drafts.map((d) => (
            <li key={d.id} className={`tc-draft ${d.status}`}>
              {d.previewUrl ? (
                <img src={d.previewUrl} alt="" />
              ) : (
                <I n="file" cls="sm" />
              )}
              <span>
                <b>{d.name}</b>
                <small>
                  {d.status === "uploading"
                    ? "Enviando..."
                    : d.status === "error"
                      ? "Falhou"
                      : formatFileSize(d.size)}
                </small>
              </span>
              <button
                type="button"
                onClick={() => removeDraft(d.id)}
                aria-label={`Remover ${d.name}`}
              >
                <I n="x" cls="sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="tc-in">
        {upload ? (
          <>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              accept="image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif,video/mp4,video/quicktime,video/x-msvideo,application/pdf,.doc,.docx"
              onChange={(e) => addFiles(e.target.files)}
              data-testid="team-chat-file"
            />
            <button
              type="button"
              className="round tc-clip"
              onClick={() => fileRef.current?.click()}
              disabled={disabled || drafts.length >= TEAM_CHAT_MAX_ATTACHMENTS}
              aria-label="Anexar arquivo"
            >
              <I n="paperclip" cls="sm" />
            </button>
          </>
        ) : null}
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          maxLength={maxBody}
          placeholder={
            disabled
              ? "Envio indisponível"
              : (placeholder ?? "Escreva uma mensagem")
          }
          aria-label="Mensagem"
          aria-describedby={hintId}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="ch-send"
          onClick={submit}
          aria-label="Enviar mensagem"
          aria-busy={sending}
          disabled={!canSend}
        >
          <I
            n={sending ? "refresh" : "send"}
            cls={sending ? "sm spin" : "sm"}
          />
        </button>
      </div>
      <small id={hintId} className="cx-hint">
        Enter envia · Shift + Enter quebra a linha
      </small>
      {nearLimit && (
        <small className="tc-count" aria-live="polite">
          {text.length}/{maxBody}
        </small>
      )}
    </div>
  );
}
