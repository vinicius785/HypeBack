import { useState } from "react";

import { ListSkeleton, StateBlock } from "@/components/message-center/list-parts";
import { ThreadHeader } from "@/components/message-center/thread-header";
import { Av, I } from "@/components/prototype/ui";
import {
  TEAM_CHAT_GROUP_NAME_MAX,
  type TeamChatConversation,
  type TeamChatGroupMember,
  type TeamChatMember,
} from "@/shared/services/team-chat";

import { roleLabel } from "./format";
import { GroupAvatar, MemberPicker } from "./group-parts";

interface GroupDetailsProps {
  conversation: TeamChatConversation;
  me: number | null;
  /** Dono ou administrador: renomeia, arquivam, escolhe pessoas. */
  canManage: boolean;
  members: TeamChatGroupMember[] | undefined;
  membersLoading: boolean;
  membersError: boolean;
  onRetryMembers: () => void;
  /** Pessoas do workspace (para adicionar ao canal). */
  candidates: TeamChatMember[] | undefined;
  busy: boolean;
  onRename: (name: string) => void;
  onAdd: (userIds: number[]) => void;
  onRemove: (member: TeamChatGroupMember) => void;
  onLeave: () => void;
  onSetArchived: (archived: boolean) => void;
  onBack: () => void;
}

/** Detalhes do canal: nome, pessoas (adicionar e tirar), arquivar e sair. Quem não gerencia só vê as pessoas e pode sair. */
export function GroupDetails({ conversation, me, canManage, members, membersLoading, membersError, onRetryMembers, candidates, busy, onRename, onAdd, onRemove, onLeave, onSetArchived, onBack }: GroupDetailsProps) {
  const group = conversation.group;
  const archived = group?.archived ?? false;
  const [name, setName] = useState(conversation.title);
  const [adding, setAdding] = useState<Set<number>>(new Set());
  const trimmed = name.trim();
  const inGroup = new Set((members ?? []).map((m) => m.user_id));
  const toAdd = (candidates ?? []).filter((m) => !inGroup.has(m.user_id));

  return (
    <>
      <ThreadHeader
        onBack={onBack}
        avatar={<GroupAvatar size={42} />}
        title="Detalhes do canal"
        subtitle={`${conversation.title}${archived ? " · arquivado" : ""}`}
        actions={
          <button type="button" className="btn out" onClick={onBack}>
            Voltar ao chat
          </button>
        }
      />
      <div className="tg-form tg-det">
        {archived ? (
          <p className="tc-block" role="status">
            <I n="lock" cls="sm" />
            Este canal está arquivado: ninguém envia mensagens, só lê o histórico.
          </p>
        ) : null}

        <div className="tg-f">
          <span>Nome</span>
          {canManage && !archived ? (
            <form
              className="tg-inline"
              onSubmit={(event) => {
                event.preventDefault();
                if (trimmed && trimmed !== conversation.title) onRename(trimmed);
              }}
            >
              <input value={name} maxLength={TEAM_CHAT_GROUP_NAME_MAX} onChange={(event) => setName(event.target.value)} aria-label="Nome do canal" autoComplete="off" />
              <button type="submit" className="btn" disabled={busy || !trimmed || trimmed === conversation.title}>
                Salvar
              </button>
            </form>
          ) : (
            <b className="tg-name">{conversation.title}</b>
          )}
        </div>

        <div className="tg-f">
          <span>
            Pessoas <em>{members ? `${members.length} no canal` : ""}</em>
          </span>
          {membersLoading ? (
            <ListSkeleton label="Carregando pessoas..." rows={3} />
          ) : membersError ? (
            <StateBlock role="alert" icon="alert" title="Não foi possível carregar as pessoas" text="Confira a conexão e tente de novo." action={{ label: "Tentar de novo", icon: "refresh", onClick: onRetryMembers }} />
          ) : (
            <ul className="tg-ul" role="list" aria-label="Pessoas do canal">
              {(members ?? []).map((m) => (
                <li key={m.user_id} className="tg-row static">
                  <Av name={m.name} src={m.avatar ?? undefined} size={36} />
                  <span className="tg-tx">
                    <b>
                      {m.name}
                      {m.user_id === me ? " (você)" : ""}
                    </b>
                    <small>{roleLabel(m.role)}</small>
                  </span>
                  {canManage && !archived && m.user_id !== me ? (
                    <button type="button" className="tg-rm" onClick={() => onRemove(m)} disabled={busy} aria-label={`Tirar ${m.name} do canal`}>
                      Tirar
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {canManage && !archived ? (
          <div className="tg-f">
            <span>Adicionar pessoas</span>
            <MemberPicker members={toAdd} selected={adding} locked={undefined} disabled={busy} label="Pessoas para adicionar" onToggle={(id) => setAdding((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; })} />
            <div className="tg-act">
              <button
                type="button"
                className="btn"
                disabled={busy || adding.size === 0}
                onClick={() => {
                  onAdd([...adding]);
                  setAdding(new Set());
                }}
              >
                <I n="plus" cls="sm" />
                Adicionar {adding.size > 0 ? adding.size : ""}
              </button>
            </div>
          </div>
        ) : null}

        <div className="tg-danger">
          {canManage ? (
            <button type="button" className="btn out" onClick={() => onSetArchived(!archived)} disabled={busy}>
              {archived ? "Desarquivar canal" : "Arquivar canal"}
            </button>
          ) : null}
          {group?.is_member ? (
            <button type="button" className="btn out tg-leave" onClick={onLeave} disabled={busy}>
              Sair do canal
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
