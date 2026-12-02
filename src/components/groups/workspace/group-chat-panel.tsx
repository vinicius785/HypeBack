import { useRef, useState, type ReactNode } from "react";

import { I } from "@/components/prototype/ui";

import { GroupChatFeed, type GroupChatFeedProps } from "./group-chat-feed";
import { GroupComposer, type ComposerFile, type ComposerRules, type GroupComposerHandle } from "./group-composer";

/**
 * O chat de um grupo: cabeçalho (capa, nome e quantos participantes), a conversa e a barra de escrever, com "solte para anexar"
 * em cima de tudo. É a mesma peça nos grupos de campanha e nos do Admin: cada lado entrega as mensagens, as regras de anexo e o
 * que o envio faz.
 */
export function GroupChatPanel({
  name,
  logo,
  membersCount,
  feed,
  canWrite,
  readOnlyNote,
  rules,
  onSend,
  busy,
  onPendingChange,
  children,
}: {
  name: string;
  logo: ReactNode;
  membersCount: number;
  feed: GroupChatFeedProps;
  canWrite: boolean;
  /** Texto no lugar da barra quando a pessoa só lê. */
  readOnlyNote: ReactNode;
  rules: ComposerRules;
  onSend: (text: string, files: ComposerFile[]) => Promise<void>;
  busy?: boolean;
  onPendingChange?: (pending: boolean) => void;
  /** Diálogos do chat (ex.: confirmar apagar). */
  children?: ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const composerRef = useRef<GroupComposerHandle>(null);
  return (
    <section
      className={`gchat${dragging ? " drag" : ""}`}
      aria-label={`Chat do grupo ${name}`}
      onDragOver={(event) => {
        if (!canWrite) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!canWrite) return;
        event.preventDefault();
        setDragging(false);
        composerRef.current?.addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <header className="gchat-h">
        <span className="gchat-lg">{logo}</span>
        <div>
          <b title={name}>{name}</b>
          <small>
            {membersCount} participante{membersCount === 1 ? "" : "s"} · o que você enviar chega a todos
          </small>
        </div>
      </header>

      <GroupChatFeed {...feed} />

      {canWrite ? (
        <GroupComposer ref={composerRef} rules={rules} onSend={onSend} busy={busy} onPendingChange={onPendingChange} />
      ) : (
        <p className="gchat-ro">{readOnlyNote}</p>
      )}
      {dragging ? (
        <div className="gdrop" aria-hidden="true">
          <I n="paperclip" />
          <b>Solte para anexar</b>
          <small>{rules.dropHint}</small>
        </div>
      ) : null}
      {children}
    </section>
  );
}
