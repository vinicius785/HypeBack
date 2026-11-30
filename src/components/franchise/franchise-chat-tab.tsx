import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { ChatComposer } from "@/components/chat/composer";
import type { ChatLine } from "@/components/chat/flow";
import { MessageFlow } from "@/components/chat/message-flow";
import { ChatColumns, type ChatSlots } from "@/components/message-center/chat-columns";
import { ConversationRow } from "@/components/message-center/conversation-row";
import { ListSearch, StateBlock } from "@/components/message-center/list-parts";
import { ThreadHeader } from "@/components/message-center/thread-header";
import { Av } from "@/components/prototype/ui";
import {
  useFranchiseAccess,
  useFranchiseChatConversations,
  useFranchiseChatMessages,
  useSendFranchiseChatMessage,
} from "@/hooks/use-franchise";
import type { FranchiseChatConversation } from "@/shared/services/franchise";
import { fmtTime } from "@/shared/utils/chat-time";

const MAX_BODY = 2000;

interface Props {
  /** Título e abas da gaveta, no topo da coluna da lista. */
  top: ReactNode;
  slots?: ChatSlots;
  onThreadChange: (open: boolean) => void;
}

function Thread({ conversation, side, onBack }: { conversation: FranchiseChatConversation; side: "franchisor" | "unit"; onBack: () => void }) {
  const query = useFranchiseChatMessages(conversation.id);
  const send = useSendFranchiseChatMessage(conversation.id);
  const bodyRef = useRef<HTMLDivElement>(null);

  const lines: ChatLine[] = useMemo(
    () =>
      (query.data ?? []).map((m) => ({
        id: m.id,
        mine: m.from === side,
        senderKey: m.from,
        senderName: m.sender_name,
        body: m.body,
        attachments: [],
        createdAt: m.created_at,
        status: m.from === side ? "sent" : undefined,
      })),
    [query.data, side],
  );

  // Acompanha as mensagens novas: a conversa fica sempre na última.
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  return (
    <>
      <ThreadHeader
        onBack={onBack}
        avatar={<Av name={conversation.title} size={42} />}
        title={conversation.title}
        subtitle={side === "franchisor" ? `Unidade · ${conversation.subtitle}` : "Conversa com a marca-mãe"}
      />
      <div className="ch-tb tc-tb" ref={bodyRef} role="log" aria-label={`Mensagens: ${conversation.title}`} aria-live="polite" aria-relevant="additions" tabIndex={0}>
        {query.isLoading ? (
          <div className="ov-empty" role="status">
            <small>Carregando mensagens...</small>
          </div>
        ) : lines.length === 0 ? (
          <div className="ov-empty big">
            <b>Sem mensagens ainda</b>
            <small>Envie a primeira mensagem abaixo.</small>
          </div>
        ) : (
          <MessageFlow lines={lines} handlers={{}} />
        )}
      </div>
      <ChatComposer
        conversationId={conversation.id}
        blockedReason={null}
        maxBody={MAX_BODY}
        sending={send.isPending}
        placeholder={side === "franchisor" ? `Escreva para ${conversation.title}` : "Escreva para a marca-mãe"}
        onSend={({ body }) => send.mutate(body, { onError: () => toast.error("Não foi possível enviar agora.") })}
      />
    </>
  );
}

/**
 * Aba da rede na gaveta de mensagens: o chat entre a marca-mãe e as unidades. A marca-mãe tem uma conversa por unidade; a unidade tem
 * uma só, com a rede (nunca com as outras unidades). Os dois lados escrevem.
 */
export function FranchiseChatTab({ top, slots, onThreadChange }: Props) {
  const { isFranchisor } = useFranchiseAccess();
  const side: "franchisor" | "unit" = isFranchisor ? "franchisor" : "unit";
  const conversations = useFranchiseChatConversations(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const list = conversations.data ?? [];
  // A unidade tem uma conversa só: já abre nela.
  useEffect(() => {
    if (side === "unit" && !selected && list.length === 1) setSelected(list[0].id);
  }, [side, selected, list]);
  const current = list.find((c) => c.id === selected) ?? null;

  useEffect(() => {
    onThreadChange(current !== null);
  }, [current, onThreadChange]);

  const needle = q.trim().toLowerCase();
  const shown = list.filter((c) => !needle || `${c.title} ${c.subtitle}`.toLowerCase().includes(needle));

  return (
    <ChatColumns
      top={top}
      slots={slots}
      list={
        <>
          {side === "franchisor" ? <ListSearch value={q} onChange={setQ} placeholder="Buscar unidade" label="Buscar unidade" /> : null}
          <div className="mc-items">
            {conversations.isLoading ? (
              <StateBlock icon="msg" title="Carregando..." text="Buscando as conversas da rede." />
            ) : conversations.isError ? (
              <StateBlock role="alert" icon="alert" title="Não foi possível carregar as conversas" text="Confira a conexão e tente de novo." action={{ label: "Tentar de novo", icon: "refresh", onClick: () => void conversations.refetch() }} />
            ) : shown.length === 0 ? (
              <StateBlock icon="search" title={needle ? "Nenhuma unidade encontrada" : "Nenhuma conversa ainda"} text={needle ? `Nada com “${q.trim()}”.` : "Quando houver unidades na rede, as conversas aparecem aqui."} />
            ) : (
              <ul className="mc-ul" role="list" aria-label={side === "franchisor" ? "Conversas com as unidades" : "Conversa com a marca-mãe"}>
                {shown.map((c, i) => (
                  <li key={c.id}>
                    <ConversationRow
                      index={i}
                      selected={selected === c.id}
                      unread={c.unread}
                      avatar={<Av name={c.title} size={44} />}
                      title={c.title}
                      tag={c.subtitle}
                      time={c.last_message ? fmtTime(c.last_message.created_at) : undefined}
                      preview={c.last_message ? `${c.last_message.mine ? "Você: " : ""}${c.last_message.body}` : "Sem mensagens ainda"}
                      onSelect={() => setSelected(c.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      }
      thread={
        current ? (
          <Thread key={current.id} conversation={current} side={side} onBack={() => setSelected(null)} />
        ) : (
          <StateBlock fill icon="msg" title="Nenhuma conversa selecionada" text={side === "franchisor" ? "Escolha uma unidade na lista para conversar." : "Escolha a conversa com a marca-mãe."} />
        )
      }
    />
  );
}
