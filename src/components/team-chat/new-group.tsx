import { useState } from "react";

import { ListSkeleton, StateBlock } from "@/components/message-center/list-parts";
import { ThreadHeader } from "@/components/message-center/thread-header";
import { I } from "@/components/prototype/ui";
import { TEAM_CHAT_GROUP_MAX_MEMBERS, TEAM_CHAT_GROUP_NAME_MAX, type TeamChatMember } from "@/shared/services/team-chat";

import { GroupAvatar, MemberPicker } from "./group-parts";

interface NewGroupProps {
  members: TeamChatMember[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  creating: boolean;
  blockedReason: string | null;
  onCreate: (input: { name: string; memberIds: number[] }) => void;
  onBack: () => void;
}

/** "Novo canal": nome e as pessoas que entram (quem cria já entra). Só o dono e os administradores chegam aqui. */
export function NewGroup({ members, isLoading, isError, onRetry, creating, blockedReason, onCreate, onBack }: NewGroupProps) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const trimmed = name.trim();
  const toggle = (id: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < TEAM_CHAT_GROUP_MAX_MEMBERS) next.add(id);
      return next;
    });
  const canCreate = trimmed.length >= 1 && !creating && !blockedReason;

  return (
    <>
      <ThreadHeader
        onBack={onBack}
        avatar={<GroupAvatar size={42} />}
        title="Novo canal"
        subtitle="Um grupo do workspace com nome e pessoas escolhidas"
        actions={
          <button type="button" className="btn out" onClick={onBack} disabled={creating}>
            Cancelar
          </button>
        }
      />
      <form
        className="tg-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canCreate) onCreate({ name: trimmed, memberIds: [...picked] });
        }}
      >
        <label className="tg-f">
          <span>
            Nome do canal <em>{name.length}/{TEAM_CHAT_GROUP_NAME_MAX}</em>
          </span>
          <input value={name} maxLength={TEAM_CHAT_GROUP_NAME_MAX} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Lançamento de dezembro" autoFocus autoComplete="off" />
        </label>

        <div className="tg-f">
          <span>
            Pessoas <em>{picked.size === 0 ? "só você, por enquanto" : `${picked.size} ${picked.size === 1 ? "escolhida" : "escolhidas"} + você`}</em>
          </span>
          {isLoading ? (
            <ListSkeleton label="Carregando pessoas..." rows={4} />
          ) : isError ? (
            <StateBlock role="alert" icon="alert" title="Não foi possível carregar as pessoas" text="Confira a conexão e tente de novo." action={{ label: "Tentar de novo", icon: "refresh", onClick: onRetry }} />
          ) : (
            <MemberPicker members={members ?? []} selected={picked} onToggle={toggle} disabled={creating} />
          )}
        </div>

        {blockedReason ? (
          <p className="tc-block" role="status">
            <I n="lock" cls="sm" />
            {blockedReason}
          </p>
        ) : null}
        <div className="tg-act">
          <button type="submit" className="btn" disabled={!canCreate}>
            <I n="plus" cls="sm" />
            {creating ? "Criando..." : "Criar canal"}
          </button>
        </div>
      </form>
    </>
  );
}
