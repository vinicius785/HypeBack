import { useMemo, useState } from "react";

import {
  AdminActionMenu,
  AdminBadge,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminListSkeleton,
  AdminPage,
  AdminPageHeader,
  adminErrorMessage,
  adminToast,
  type AdminBadgeTone,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminCapabilities } from "@/hooks/admin/use-admin-team";
import { useMarketItemMutations, useMarketItems } from "@/hooks/admin/use-admin-marketplace";
import { useAdminPlans } from "@/hooks/admin/use-admin-plans";
import { formatInt } from "@/lib/admin/format";
import { ITEM_PLAN_ALL, itemPlanLabel, type MarketItem } from "@/shared/marketplace.types";

import { CouponDrawer } from "./coupon-drawer";
import { ItemDialog } from "./item-dialog";

import "@/styles/admin-hype-points.css";

function stockLabel(item: MarketItem): { text: string; tone: AdminBadgeTone } {
  // Item de cupom não se mede pelo campo de estoque: o que acaba são os códigos.
  if (item.digital_action?.kind === "coupon" && item.coupons_available !== undefined) {
    if (item.coupons_available === 0) return { text: "Sem código", tone: "bad" };
    return { text: `${formatInt(item.coupons_available)} ${item.coupons_available === 1 ? "código" : "códigos"}`, tone: "ok" };
  }
  if (item.stock === null) return { text: "Ilimitado", tone: "muted" };
  if (item.stock === 0) return { text: "Esgotado", tone: "bad" };
  return { text: `${formatInt(item.stock)} un.`, tone: "ok" };
}

/**
 * Marketplace (`/admin/marketplace`): o que o criador pode trocar por Hype Points. Benefícios digitais são entregues
 * sozinhos no resgate; produtos físicos viram pedidos. A API ainda não tem as rotas: a lista nasce VAZIA e o que
 * for criado vive só na memória desta aba (`admin-marketplace.ts`). Sem dados de exemplo de propósito: isto está no ar.
 */
export function AdminMarketplacePage() {
  const capabilities = useAdminCapabilities();
  // Quem lê um código de cupom pode usá-lo: o estoque é só do administrador da plataforma.
  const canSeeCoupons = !capabilities.loading && capabilities.isAdmin;
  const query = useMarketItems();
  /* Só para dar nome ao plano mínimo no cartão. Sem o catálogo o cartão mostra o código do plano, nunca `undefined`. */
  const plans = useAdminPlans("user");
  const { remove, update } = useMarketItemMutations();
  const [form, setForm] = useState<{ item?: MarketItem } | null>(null);
  const [deleting, setDeleting] = useState<MarketItem | null>(null);
  const [coupons, setCoupons] = useState<MarketItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>();
  const rows = useMemo(() => query.data, [query.data]);

  const toggleActive = async (item: MarketItem) => {
    const { id, redeemed: _redeemed, ...body } = item;
    try {
      await update.mutateAsync({ id, body: { ...body, active: !item.active } });
      adminToast.success(item.active ? "Item desativado." : "Item ativado.");
    } catch (failure) {
      adminToast.error(adminErrorMessage(failure, "Não foi possível alterar o item."));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      await remove.mutateAsync(deleting.id);
      adminToast.success("Item excluído.");
      setDeleting(null);
    } catch (failure) {
      setDeleteError(adminErrorMessage(failure, "Não foi possível excluir o item."));
    }
  };

  return (
    <AdminPage>
      <AdminPageHeader
        title="Marketplace"
        subtitle="O que o criador troca por Hype Points: benefícios digitais, entregues sozinhos, e produtos físicos, que viram pedidos. Ainda sem ligação com a API: a lista vem de lá, e nada feito aqui fica salvo."
        actions={
          <button type="button" className="btn" onClick={() => setForm({})}>
            <I n="plus" cls="sm" />
            Novo item
          </button>
        }
      />

      {query.isLoading ? (
        <AdminListSkeleton rows={6} ariaLabel="Carregando itens" />
      ) : query.error ? (
        <AdminErrorState error={query.error} onRetry={() => void query.refetch()} retrying={query.isRefetching} boxed />
      ) : !rows || rows.length === 0 ? (
        <AdminEmptyState title="Nenhum item ainda" description="Os itens vêm da API, que ainda não tem essas rotas. Enquanto isso a lista fica vazia." boxed />
      ) : (
        <ul className="adm-hp-grid-cards" aria-label="Itens do marketplace">
          {rows.map((item) => {
            const stock = stockLabel(item);
            return (
              <li key={item.id} className="adm-card adm-card-flush adm-hp-itemcard" data-off={item.active ? undefined : "true"}>
                <div className="adm-hp-itemcard-img">
                  {item.images[0] ? <img src={item.images[0].url} alt="" /> : <I n="image" />}
                  <span className="adm-hp-itemcard-tags">
                    <AdminBadge tone={item.kind === "digital" ? "brand" : "muted"}>{item.kind === "digital" ? "Digital" : "Físico"}</AdminBadge>
                    {item.featured ? <AdminBadge tone="brand">Destaque</AdminBadge> : null}
                    {!item.active ? <AdminBadge tone="muted">Inativo</AdminBadge> : null}
                  </span>
                  <span className="adm-hp-itemcard-menu">
                    <AdminActionMenu
                      iconOnly
                      variant="ghost"
                      ariaLabel={`Ações de “${item.title}”`}
                      items={[
                        { id: "edit", label: "Editar", onSelect: () => setForm({ item }) },
                        ...(item.digital_action?.kind === "coupon" && canSeeCoupons
                          ? [{ id: "coupons", label: "Códigos", onSelect: () => setCoupons(item) }]
                          : []),
                        { id: "toggle", label: item.active ? "Desativar" : "Ativar", onSelect: () => void toggleActive(item) },
                        { id: "delete", label: "Excluir", tone: "danger", onSelect: () => (setDeleteError(undefined), setDeleting(item)) },
                      ]}
                    />
                  </span>
                </div>
                <div className="adm-hp-itemcard-body">
                  <b>{item.title}</b>
                  <p>{item.short_description}</p>
                  <div className="adm-hp-itemcard-buy">
                    <strong>{formatInt(item.cost_points)} HP</strong>
                    <AdminBadge tone={stock.tone}>{stock.text}</AdminBadge>
                  </div>
                  <small>
                    {item.min_plan === ITEM_PLAN_ALL ? "Todos os planos" : `Plano ${itemPlanLabel(item.min_plan, plans.data)}+`} · {formatInt(item.redeemed)} {item.redeemed === 1 ? "resgate" : "resgates"}
                  </small>
                </div>
                <button type="button" className="adm-hp-itemcard-open" aria-label={`Editar “${item.title}”`} onClick={() => setForm({ item })} />
              </li>
            );
          })}
        </ul>
      )}

      {form ? <ItemDialog item={form.item} onClose={() => setForm(null)} /> : null}

      <CouponDrawer item={coupons} onClose={() => setCoupons(null)} />

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Item · ${deleting.title}` : undefined}
        title="Excluir este item?"
        description="Ele some do marketplace na hora. Item que já foi resgatado não pode ser excluído: desative."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir item"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </AdminPage>
  );
}
