import { useState } from "react";

import { ListSearch } from "@/components/message-center/list-parts";
import { Av, I } from "@/components/prototype/ui";
import type { TeamChatMember } from "@/shared/services/team-chat";

import { roleLabel } from "./format";

/** Avatar de um canal com nome (o "#" do protótipo: ícone de pessoas num círculo). */
export function GroupAvatar({ size = 44 }: { size?: number }) {
  return (
    <span className="mc-ch tg-av" style={{ width: size, height: size }} aria-hidden="true">
      <I n="users" />
    </span>
  );
}

/**
 * Escolha de pessoas para um canal (criar ou adicionar): busca, marca de várias e o total escolhido. As pessoas que
 * já estão no canal aparecem marcadas e travadas.
 */
export function MemberPicker({
  members,
  selected,
  onToggle,
  locked,
  disabled,
  label = "Pessoas",
}: {
  members: readonly TeamChatMember[];
  selected: ReadonlySet<number>;
  onToggle: (userId: number) => void;
  /** Já estão no canal: marcadas e sem poder desmarcar. */
  locked?: ReadonlySet<number>;
  disabled?: boolean;
  label?: string;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const list = members.filter((m) => !needle || m.name.toLowerCase().includes(needle) || roleLabel(m.role).toLowerCase().includes(needle));
  return (
    <div className="tg-pick">
      <ListSearch value={q} onChange={setQ} placeholder="Buscar por nome ou função" label={`Buscar ${label.toLowerCase()}`} />
      {list.length === 0 ? (
        <p className="tg-none">{members.length === 0 ? "Ninguém mais no workspace para escolher." : `Nada com “${q.trim()}”.`}</p>
      ) : (
        <ul className="tg-ul" role="list" aria-label={label}>
          {list.map((m) => {
            const isLocked = locked?.has(m.user_id) ?? false;
            const on = isLocked || selected.has(m.user_id);
            return (
              <li key={m.user_id}>
                <label className={`tg-row${on ? " on" : ""}`}>
                  <input type="checkbox" checked={on} disabled={disabled || isLocked} onChange={() => onToggle(m.user_id)} />
                  <Av name={m.name} src={m.avatar ?? undefined} size={36} />
                  <span className="tg-tx">
                    <b>{m.name}</b>
                    <small>{isLocked ? "Já está no canal" : roleLabel(m.role)}</small>
                  </span>
                  <i className="tg-ck" aria-hidden="true">
                    {on ? <I n="check" cls="sm" /> : null}
                  </i>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
