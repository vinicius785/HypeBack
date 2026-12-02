import { useState } from "react";

import { ConversationRow } from "@/components/message-center/conversation-row";
import { FilterRow, ListSearch, ListSkeleton, StateBlock, type ListFilter } from "@/components/message-center/list-parts";
import { Av, I } from "@/components/prototype/ui";
import type { TeamChatConversation } from "@/shared/services/team-chat";
import { fmtTime } from "@/shared/utils/chat-time";

import { conversationPreview } from "./format";
import { GroupAvatar } from "./group-parts";

export type ConversationListStatus = "ready" | "loading" | "error" | "unavailable";

interface ConversationListProps {
  conversations: TeamChatConversation[];
  selectedId: string | null;
  me: number | null;
  status: ConversationListStatus;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  /** "Nova conversa" está aberta na área da conversa. */
  newOpen?: boolean;
  /** Sem permissão de escrita (workspace arquivado etc.): "Nova conversa" fica desabilitada. */
  newDisabled?: boolean;
  /** Dono/administrador de um plano com canais: mostra "Novo canal". */
  onNewGroup?: () => void;
  newGroupOpen?: boolean;
  /** Canais arquivados (só dono e administrador): ficam numa seção própria, para poder desarquivar. */
  archived?: TeamChatConversation[];
}

/**
 * Lista da aba Equipe: busca, filtros (Todas / Não lidas) e "Nova conversa" sempre à vista; o canal vem primeiro, as
 * conversas 1 a 1 depois. Cada situação sem conversa (nenhuma, nada achado, nenhuma não lida) diz o que fazer.
 */
export function ConversationList({ conversations, selectedId, me, status, onRetry, onSelect, onNew, newOpen, newDisabled, onNewGroup, newGroupOpen, archived = [] }: ConversationListProps) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<ListFilter>("all");

  if (status === "unavailable") {
    return (
      <StateBlock
        icon="clock"
        title="Disponível em breve"
        text="O chat da equipe ainda está sendo liberado. As conversas com criadores seguem na aba Criadores."
      />
    );
  }

  const needle = q.trim().toLowerCase();
  const unreadCount = conversations.filter((c) => c.unread > 0).length;
  const list = conversations.filter((c) => (filter === "all" || c.unread > 0) && (!needle || c.title.toLowerCase().includes(needle)));
  const channels = list.filter((c) => c.kind === "channel");
  const groups = list.filter((c) => c.kind === "group");
  const directs = list.filter((c) => c.kind === "direct");
  const archivedList = archived.filter((c) => !needle || c.title.toLowerCase().includes(needle));

  const row = (c: TeamChatConversation, i: number) => {
    const channel = c.kind === "channel";
    const group = c.kind === "group";
    return (
      <li key={c.id}>
        <ConversationRow
          index={i}
          selected={selectedId === c.id}
          unread={c.unread}
          channel={channel}
          avatar={channel ? undefined : group ? <GroupAvatar /> : <Av name={c.peer?.name ?? c.title} src={c.peer?.avatar ?? undefined} size={44} />}
          title={c.title}
          kind={channel ? "Canal geral" : group ? (c.group?.archived ? "Arquivado" : `${c.group?.members_count ?? 0} ${c.group?.members_count === 1 ? "pessoa" : "pessoas"}`) : undefined}
          time={c.last_message ? fmtTime(c.last_message.created_at) : undefined}
          preview={conversationPreview(c, me)}
          onSelect={() => onSelect(c.id)}
        />
      </li>
    );
  };

  let body;
  if (status === "loading") {
    body = <ListSkeleton label="Carregando conversas..." />;
  } else if (status === "error") {
    body = (
      <StateBlock
        role="alert"
        icon="alert"
        title="Não foi possível carregar as conversas"
        text="Confira a conexão e tente de novo."
        action={{ label: "Tentar de novo", icon: "refresh", onClick: onRetry }}
      />
    );
  } else if (conversations.length === 0) {
    body = (
      <StateBlock
        icon="msg"
        title="Nenhuma conversa ainda"
        text="Comece uma conversa com alguém do seu workspace."
        action={newDisabled ? undefined : { label: "Nova conversa", icon: "plus", onClick: onNew }}
      />
    );
  } else if (list.length === 0) {
    body =
      filter === "un" && !needle ? (
        <StateBlock
          icon="check"
          title="Nenhuma conversa não lida"
          text="Você está em dia com a equipe."
          action={{ label: "Ver todas as conversas", onClick: () => setFilter("all") }}
        />
      ) : (
        <StateBlock
          icon="search"
          title="Nenhuma conversa encontrada"
          text={needle ? `Nada com “${q.trim()}”. Tente outro nome.` : "Tente outro filtro."}
          action={{ label: needle ? "Limpar busca" : "Ver todas as conversas", onClick: () => (needle ? setQ("") : setFilter("all")) }}
        />
      );
  } else {
    body = (
      <ul className="mc-ul" role="list" aria-label="Conversas da equipe">
        {channels.length > 0 && (groups.length > 0 || directs.length > 0) && (
          <li role="presentation" className="mc-sec">
            Canal
          </li>
        )}
        {channels.map((c, i) => row(c, i))}
        {groups.length > 0 && (
          <li role="presentation" className="mc-sec">
            Canais
          </li>
        )}
        {groups.map((c, i) => row(c, channels.length + i))}
        {directs.length > 0 && (channels.length > 0 || groups.length > 0) && (
          <li role="presentation" className="mc-sec">
            Conversas diretas
          </li>
        )}
        {directs.map((c, i) => row(c, channels.length + groups.length + i))}
        {archivedList.length > 0 && (
          <li role="presentation" className="mc-sec">
            Arquivados
          </li>
        )}
        {archivedList.map((c, i) => row(c, channels.length + groups.length + directs.length + i))}
      </ul>
    );
  }

  return (
    <>
      <ListSearch value={q} onChange={setQ} placeholder="Buscar conversa ou pessoa" />
      <FilterRow filter={filter} onFilter={setFilter} unread={unreadCount}>
        <button type="button" className="btn mc-new" onClick={onNew} disabled={newDisabled} aria-pressed={newOpen || undefined} title="Nova conversa">
          <I n="plus" cls="sm" />
          <span className="mc-new-t">Nova conversa</span>
        </button>
        {onNewGroup ? (
          <button type="button" className="btn out mc-new" onClick={onNewGroup} disabled={newDisabled} aria-pressed={newGroupOpen || undefined} title="Novo canal">
            <I n="users" cls="sm" />
            <span className="mc-new-t">Novo canal</span>
          </button>
        ) : null}
      </FilterRow>
      <div className="mc-items">{body}</div>
    </>
  );
}
