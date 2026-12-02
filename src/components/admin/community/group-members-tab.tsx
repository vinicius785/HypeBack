import { useState } from "react";

import { AdminConfirmDialog, adminToast } from "@/components/admin/platform";
import { Av, I } from "@/components/prototype/ui";
import { CreatorPicker, failureLines, memberError } from "./creator-picker";
import { useAddGroupMembers, useGroupMembers, useRemoveGroupMember } from "@/hooks/use-groups";
import { formatDate } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityGroupMember } from "@/shared/types";

import "@/styles/admin-community.css";

const ROLE_LABEL: Record<CommunityGroupMember["role"], string> = { member: "Participante", moderator: "Moderador", admin: "Admin do grupo" };

/**
 * A lista de participantes do grupo, no mesmo desenho da lista do grupo de campanha (dentro do cartão do grupo): busca, uma
 * linha por pessoa com o papel e a data, "Remover" para participantes comuns e a paginação. Adicionar criadores é o botão
 * "Adicionar" do cartão (`AddCreatorsDialog`), com a entrada trancada ou não: o admin sempre pode.
 */
export function GroupMembers({ groupId, locked }: { groupId: string; locked: boolean }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState<CommunityGroupMember | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const members = useGroupMembers(groupId, { q: q.trim(), page });
  const remove = useRemoveGroupMember(groupId);

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveError(null);
    try {
      await remove.mutateAsync(removing.user_id);
      adminToast.success(`${removing.name} saiu do grupo.`);
      setRemoving(null);
    } catch (err) {
      setRemoveError(memberError(err, "Não foi possível remover."));
    }
  };

  const rows = members.data?.items ?? [];
  const meta = members.data?.meta;
  const totalPages = meta?.total_pages ?? 0;

  return (
    <>
      <label className="gp-find">
        <I n="search" cls="sm" />
        <input
          placeholder="Buscar participante"
          aria-label="Buscar participante"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          autoComplete="off"
        />
      </label>
      {locked ? (
        <p className="gp-lock">
          <I n="lock" cls="sm" /> Entrada só por convite: os criadores entram quando você os adiciona.
        </p>
      ) : null}

      <div className="gpl-w">
        {members.isLoading ? (
          <p className="gp-empty">Carregando participantes…</p>
        ) : members.error ? (
          <p className="gp-empty">{members.error instanceof Error ? members.error.message : "Não foi possível carregar."}</p>
        ) : rows.length === 0 ? (
          <p className="gp-empty">{q.trim() ? "Ninguém encontrado." : "Nenhum participante ainda. Use “Adicionar” para convidar criadores."}</p>
        ) : (
          <div className="ctlist gpl">
            {rows.map((m) => (
              <div key={m.user_id} className="gpr">
                <span className="gpr-c" />
                <Av name={m.name} src={getUploadUrl(m.photo ?? undefined)} size={36} />
                <div className="gpr-m">
                  <b title={m.name}>{m.name}</b>
                  <small title={m.email ?? undefined}>
                    {[m.username ? `@${m.username}` : m.email, `desde ${formatDate(m.joined_at)}`].filter(Boolean).join(" · ")}
                  </small>
                </div>
                {m.role === "member" ? (
                  <button type="button" className="gpr-a" aria-label={`Remover ${m.name} do grupo`} onClick={() => setRemoving(m)}>
                    <I n="trash" cls="sm" />
                    Remover
                  </button>
                ) : (
                  <span className="gsp">{ROLE_LABEL[m.role]}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {totalPages > 1 ? (
        <div className="gp-pg">
          <small>
            Página {page} de {totalPages} · {meta?.total}
          </small>
          <span>
            <button type="button" className="lnk" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </button>
            <button type="button" className="lnk" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Próxima
            </button>
          </span>
        </div>
      ) : null}

      <AdminConfirmDialog
        open={removing !== null}
        tone="danger"
        eyebrow={removing ? `Participante · ${removing.name}` : undefined}
        title="Tirar do grupo?"
        description={
          removing
            ? `${removing.name} deixa de ver e de escrever neste grupo.${locked ? " Como a entrada é só por convite, só volta se você adicionar de novo." : ""}`
            : undefined
        }
        reason={false}
        confirmLabel="Tirar do grupo"
        pending={remove.isPending}
        pendingLabel="Removendo…"
        error={removeError}
        onConfirm={() => void confirmRemove()}
        onClose={() => {
          if (remove.isPending) return;
          setRemoving(null);
          setRemoveError(null);
        }}
      />
    </>
  );
}

/** Busca criadores no catálogo e adiciona vários de uma vez. Quem não entrou fica listado com o motivo. */
export function AddCreatorsDialog({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const [selected, setSelected] = useState<Map<number, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const add = useAddGroupMembers(groupId);

  const confirm = async () => {
    setError(null);
    try {
      const result = await add.mutateAsync([...selected.keys()]);
      const failed = failureLines(result, selected);
      if (result.meta.joined > 0) adminToast.success(`${result.meta.joined} ${result.meta.joined === 1 ? "criador adicionado" : "criadores adicionados"}.`);
      if (failed.length > 0) {
        // Quem entrou (ou já estava) sai da seleção; fica só quem falhou, com o motivo à vista.
        const stay = new Set(result.items.filter((row) => row.status === "failed").map((row) => row.user_id));
        setSelected((prev) => new Map([...prev].filter(([id]) => stay.has(id))));
        setError(failed.join(" · "));
        return;
      }
      onClose();
    } catch (err) {
      setError(memberError(err, "Não foi possível adicionar."));
    }
  };

  const count = selected.size;
  return (
    <AdminConfirmDialog
      open
      eyebrow="Participantes"
      title="Adicionar criadores ao grupo"
      description="Busque no catálogo e marque quem vai entrar. Eles passam a ver o grupo no app."
      reason={false}
      confirmLabel={count > 0 ? `Adicionar ${count} ${count === 1 ? "criador" : "criadores"}` : "Adicionar"}
      pendingLabel="Adicionando…"
      pending={add.isPending}
      confirmDisabled={count === 0}
      error={error}
      dirty={count > 0}
      onConfirm={() => void confirm()}
      onClose={onClose}
    >
      <CreatorPicker selected={selected} onChange={setSelected} disabled={add.isPending} />
    </AdminConfirmDialog>
  );
}
