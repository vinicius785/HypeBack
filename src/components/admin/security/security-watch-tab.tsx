import { useMemo, useState } from "react";

import { AdminEmptyState, AdminErrorState, AdminListSkeleton, AdminSection } from "@/components/admin/platform";
import { useSecurityWatchIps, useSecurityWatchlist, useStopWatching, useStopWatchingIp } from "@/hooks/admin/use-admin-security";
import type { SecurityWatch, SecurityWatchIp } from "@/shared/admin-platform.types";

import { DEFAULT_WATCH_FILTER, type WatchFilter } from "./security-labels";
import { WatchIpDialog } from "./security-watch-ips";
import { WatchTriage, type WatchItem } from "./security-watch-triage";
import { WatchDialog as WatchEmailDialog } from "./security-watchlist-tab";

import "@/styles/admin-security.css";

/** Quem está sob vigilância no cadastro, junto: ativos primeiro; dentro de cada grupo, o mais recente no topo. */
function sortItems(list: readonly WatchItem[]): WatchItem[] {
  return [...list].sort((a, b) => Number(b.active) - Number(a.active) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/**
 * Aba "Vigiados": e-mails e IPs numa lista só (o tipo aparece em cada item). O filtro, a busca e os botões "Vigiar" ficam na ilha
 * da tela (`SecurityPage`), que passa o estado pronto: aqui só se mostra a lista e se cuida do "Parar de vigiar" e do "Reativar".
 */
export function SecurityWatchTab({
  filter,
  term,
  onClearFilters,
  onShowAll,
}: {
  filter: WatchFilter;
  term: string;
  onClearFilters: () => void;
  /** Passa o filtro para "Todos" (quando não há nenhum vigiado ativo e só restam os encerrados). */
  onShowAll: () => void;
}) {
  const emails = useSecurityWatchlist();
  const ips = useSecurityWatchIps();
  const stopEmail = useStopWatching();
  const stopIp = useStopWatchingIp();
  const [reactivatingEmail, setReactivatingEmail] = useState<SecurityWatch | null>(null);
  const [reactivatingIp, setReactivatingIp] = useState<SecurityWatchIp | null>(null);

  const all = useMemo(() => {
    const emailItems: WatchItem[] = (emails.data ?? []).map((watch) => ({
      id: watch.id,
      kind: "email",
      label: watch.email,
      accountName: watch.registered_user ? watch.registered_user.name?.trim() || `Conta #${watch.registered_user.id}` : null,
      accountId: watch.registered_user?.id ?? null,
      accountEmail: watch.registered_user?.email ?? null,
      photo: watch.registered_user?.photo ?? null,
      reason: watch.reason,
      active: watch.active,
      createdAt: watch.created_at,
      deactivatedAt: watch.deactivated_at,
      expiresAt: watch.expires_at,
      lastActivityAt: watch.last_activity_at,
    }));
    const ipItems: WatchItem[] = (ips.data ?? []).map((watch) => ({
      id: watch.id,
      kind: "ip",
      label: watch.ip,
      mono: true,
      reason: watch.reason,
      active: watch.active,
      createdAt: watch.created_at,
      deactivatedAt: watch.deactivated_at,
      expiresAt: watch.expires_at,
      lastActivityAt: watch.last_activity_at,
    }));
    return sortItems([...emailItems, ...ipItems]);
  }, [emails.data, ips.data]);

  const items = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return all.filter((item) => {
      if (filter === "active" && !item.active) return false;
      if (filter === "inactive" && item.active) return false;
      if (!needle) return true;
      return [item.label, item.accountName, item.accountEmail, item.reason].some((text) => text?.toLowerCase().includes(needle));
    });
  }, [all, filter, term]);

  const loading = emails.isLoading || ips.isLoading;
  // Os IPs são um extra: se só eles falharem (ex.: API ainda sem a rota), os e-mails continuam aparecendo.
  const error = emails.error;
  const refetch = () => {
    void emails.refetch();
    void ips.refetch();
  };

  let body;
  if (loading) body = <AdminListSkeleton variant="rows" rows={3} ariaLabel="Carregando vigiados…" />;
  else if (error) body = <AdminErrorState compact error={error} onRetry={refetch} retrying={emails.isRefetching || ips.isRefetching} />;
  else if (all.length === 0) {
    body = <AdminEmptyState compact icon="eye" title="Nenhum vigiado" description="Use “Vigiar”, na ilha, e a sentinela avisa quando houver atividade." />;
  } else if (items.length === 0 && filter === DEFAULT_WATCH_FILTER && !term.trim()) {
    body = (
      <AdminEmptyState
        compact
        icon="eye"
        title="Nenhum vigiado ativo"
        description="Todos os vigiados da lista já foram encerrados. O histórico está em “Todos”."
        action={
          <button type="button" className="btn out adm-btn-sm" onClick={onShowAll}>
            Ver todos
          </button>
        }
      />
    );
  } else if (items.length === 0) {
    body = (
      <AdminEmptyState
        compact
        icon="search"
        title="Nada encontrado"
        description="Nenhum vigiado combina com o filtro ou a busca."
        action={
          <button type="button" className="btn out adm-btn-sm" onClick={onClearFilters}>
            Limpar filtros
          </button>
        }
      />
    );
  } else {
    body = (
      <WatchTriage
        items={items}
        onStop={(item) => (item.kind === "ip" ? stopIp.mutateAsync(item.id) : stopEmail.mutateAsync(item.id))}
        onReactivate={(item) => {
          if (item.kind === "ip") setReactivatingIp(ips.data?.find((watch) => watch.id === item.id) ?? null);
          else setReactivatingEmail(emails.data?.find((watch) => watch.id === item.id) ?? null);
        }}
      />
    );
  }

  return (
    <>
      <AdminSection flush title="Quem estamos vigiando" description="Quando um destes e-mails abre sessão ou um destes IPs aparece, a API cria um alerta.">
        {body}
      </AdminSection>
      {reactivatingEmail ? <WatchEmailDialog initial={{ email: reactivatingEmail.email, reason: reactivatingEmail.reason }} onClose={() => setReactivatingEmail(null)} /> : null}
      {reactivatingIp ? <WatchIpDialog initialIp={reactivatingIp.ip} initialReason={reactivatingIp.reason} onClose={() => setReactivatingIp(null)} /> : null}
    </>
  );
}
