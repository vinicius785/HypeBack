import { useId, useState } from "react";

import { AdminEmptyState, AdminErrorState, AdminSkeleton, adminErrorMessage } from "@/components/admin/platform";
import { Av, I } from "@/components/prototype/ui";
import { useAdminList } from "@/hooks/admin/use-admin-queries";
import { getUploadUrl } from "@/lib/utils/api";
import type { AdminCreatorListItem } from "@/shared/admin-platform.types";
import type { GroupMembersBulkResult } from "@/shared/types";

import "@/styles/admin-community.css";

const SEARCH_MIN = 2;

/** Por que um criador não entrou no grupo (motivos do lote), em português. */
const BULK_REASON: Record<string, string> = {
  user_not_found: "conta não encontrada",
  not_a_creator: "não é criador",
  account_inactive: "conta inativa",
};

/** Erros de domínio da remoção e do lote, em português claro; o resto usa o texto do servidor. */
export function memberError(err: unknown, fallback: string): string {
  switch ((err as { code?: string } | null)?.code) {
    case "member_is_moderator":
      return "Esta pessoa modera o grupo. Tire o papel na aba Moderadores antes de removê-la.";
    case "member_not_found":
      return "Esta pessoa já não está no grupo.";
    case "campaign_group_managed":
      return "Este grupo é de uma campanha: os participantes são gerenciados pela própria campanha.";
    default:
      return adminErrorMessage(err, fallback);
  }
}

/** Uma frase por criador que não entrou, com o motivo. */
export function failureLines(result: GroupMembersBulkResult, names: Map<number, string>): string[] {
  return result.items
    .filter((row) => row.status === "failed")
    .map((row) => `${names.get(row.user_id) ?? `Criador ${row.user_id}`}: ${(row.reason && BULK_REASON[row.reason]) || row.reason || "não foi possível adicionar."}`);
}

/**
 * Escolha de criadores do catálogo: busca por nome ou e-mail (só depois do mínimo de letras), marcados em destaque no topo e a
 * lista de resultados com caixa de seleção. É controlado: quem usa guarda o `Map` (id → nome) e decide o que fazer com ele.
 */
export function CreatorPicker({
  selected,
  onChange,
  disabled,
  autoFocus = true,
}: {
  selected: Map<number, string>;
  onChange: (next: Map<number, string>) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const [term, setTerm] = useState("");
  const search = term.trim();
  const searching = search.length >= SEARCH_MIN;
  // Sem o mínimo de letras a consulta nem sai: sem busca ela devolveria "todo mundo".
  const results = useAdminList<AdminCreatorListItem>({
    resource: "creators",
    path: "/admin/creators",
    params: { search, page: 1, per_page: 8 },
    scope: ["group-picker"],
    enabled: searching,
  });
  const list = searching ? (results.data?.data ?? []) : [];
  const inputId = useId();

  const toggle = (id: number, name: string) => {
    const next = new Map(selected);
    if (next.has(id)) next.delete(id);
    else next.set(id, name);
    onChange(next);
  };

  return (
    <div className="gpx-cp">
      <div className="adm-field">
        <label htmlFor={inputId}>Buscar criador</label>
        <input
          id={inputId}
          className="adm-input"
          autoFocus={autoFocus}
          autoComplete="off"
          placeholder="Nome ou e-mail"
          value={term}
          disabled={disabled}
          onChange={(e) => setTerm(e.target.value)}
        />
      </div>
      {selected.size > 0 ? (
        <ul className="gpx-chips" aria-label="Criadores marcados">
          {[...selected].map(([id, name]) => (
            <li key={id}>
              {name}
              <button type="button" aria-label={`Desmarcar ${name}`} disabled={disabled} onClick={() => toggle(id, name)}>
                <I n="x" cls="sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {searching ? (
        results.isLoading ? (
          <AdminSkeleton height={48} />
        ) : results.error ? (
          <AdminErrorState error={results.error} onRetry={() => void results.refetch()} compact />
        ) : list.length === 0 ? (
          <AdminEmptyState compact title="Nenhum criador encontrado" />
        ) : (
          <ul className="gpx-pick" aria-label="Criadores encontrados">
            {list.map((creator) => (
              <li key={creator.id}>
                <label>
                  <input type="checkbox" checked={selected.has(creator.id)} disabled={disabled} onChange={() => toggle(creator.id, creator.name)} />
                  <Av name={creator.name} src={getUploadUrl(creator.photo ?? undefined)} size={34} />
                  <span>
                    <b>{creator.name}</b>
                    <small>{creator.email}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )
      ) : (
        <small className="gpx-hint">Digite pelo menos {SEARCH_MIN} letras para buscar.</small>
      )}
    </div>
  );
}
