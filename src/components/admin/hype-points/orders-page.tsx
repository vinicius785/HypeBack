import { useState } from "react";

import {
  AdminBadge,
  AdminEntityCell,
  AdminFilterBar,
  AdminPage,
  AdminPageHeader,
  AdminPager,
  AdminRefreshButton,
  AdminSearchInput,
  AdminSection,
  AdminTable,
  type AdminFilterDef,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminCapabilities } from "@/hooks/admin/use-admin-team";
import { useOrders } from "@/hooks/admin/use-admin-orders";
import { formatDate, formatDateTime, formatInt } from "@/lib/admin/format";
import { ORDER_NEXT, orderCanBeCanceled, type Order, type OrderStatus } from "@/shared/orders.types";

import { OrderActionDialog, OrderDrawer, type OrderAction } from "./order-drawer";
import { ORDER_ADVANCE_LABEL, ORDER_STATUS_LABEL, ORDER_STATUS_OPTIONS, ORDER_STATUS_TONE } from "./order-format";

import "@/styles/admin-hype-points.css";

const PER_PAGE = 20;

/**
 * Pedidos (`/admin/pedidos`): os produtos físicos que o criador trocou por Hype Points e que a equipe precisa
 * despachar. A fila anda numa ordem só — aguardando, em separação, enviado, entregue — e cancelar devolve os
 * pontos ao criador. O endereço é dado pessoal: só o administrador da plataforma vê.
 * A API ainda não tem as rotas: a fila usa dados de exemplo.
 */
export function AdminOrdersPage() {
  const capabilities = useAdminCapabilities();
  // Quem despacha e quem vê o endereço é só o administrador da plataforma (decisão de 04/12): suporte e somente
  // leitura acompanham a fila, mas não a movem. Não há chave de permissão para pedidos, e isto só decide o que
  // aparece — a API confere o papel em cada escrita. `isAdmin` sozinho, como as outras filas do Admin: o hook já
  // só responde `true` depois de saber o papel, então somar `loading` aqui não adiantaria nada.
  const canManage = capabilities.isAdmin;

  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [action, setAction] = useState<OrderAction | null>(null);

  const q = text.trim().length >= 2 ? text.trim() : undefined;
  const list = useOrders({ status, q, page, per_page: PER_PAGE });
  const meta = list.data?.meta;

  const filters: AdminFilterDef[] = [
    { kind: "select", key: "status", label: "Status", options: ORDER_STATUS_OPTIONS, defaultValue: "all", inline: true },
  ];

  const columns: AdminTableColumn<Order>[] = [
    {
      key: "order",
      header: "Pedido",
      width: "minmax(0, 1.4fr)",
      primary: true,
      cell: (order) => (
        <span className="adm-hp-cell">
          <b>{order.number}</b>
          <small>{order.item.title}</small>
        </span>
      ),
    },
    {
      key: "creator",
      header: "Criador",
      width: "minmax(0, 1.6fr)",
      cell: (order) => <AdminEntityCell name={order.creator.name} photo={order.creator.photo} subtitle={order.creator.email} size={36} />,
    },
    {
      key: "cost",
      header: "Custo",
      width: "110px",
      align: "right",
      nowrap: true,
      hideBelow: "sm",
      cell: (order) => `${formatInt(order.cost_points)} HP`,
    },
    {
      key: "status",
      header: "Status",
      width: "130px",
      cell: (order) => <AdminBadge tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</AdminBadge>,
    },
    {
      key: "placed",
      header: "Feito em",
      width: "120px",
      nowrap: true,
      hideBelow: "md",
      cell: (order) => <span title={formatDateTime(order.placed_at)}>{formatDate(order.placed_at)}</span>,
    },
    {
      key: "actions",
      header: "",
      headerLabel: "Ações",
      mobileLabel: "",
      width: canManage ? "220px" : "110px",
      cell: (order) => {
        const next = ORDER_NEXT[order.status];
        return (
          <div className="adm-hp-ord-act">
            <button type="button" className="btn out adm-btn-sm" onClick={() => setOpenId(order.id)}>
              Detalhes
            </button>
            {canManage && next && (
              <button type="button" className="btn adm-btn-sm" onClick={() => setAction({ order, kind: "advance", to: next })}>
                {ORDER_ADVANCE_LABEL[next]}
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <AdminPage>
      <AdminPageHeader
        title="Pedidos"
        subtitle="Os produtos físicos que o criador trocou por Hype Points. Cancelar um pedido devolve os pontos a ele. Ainda sem ligação com a API: a lista vem de lá, e nada feito aqui fica salvo."
      />

      {/*
       * Quem não despacha vê a fila sem botão nenhum de ação. O porquê vem numa linha discreta abaixo do cabeçalho,
       * como o Admin já diz a quem só pode ver uma conta (`AdminUserActionNotice`): o resumo da página continua
       * contando o que a fila é, e o aviso fala com a pessoa, não com a regra.
       */}
      {!canManage && (
        <p className="adm-hp-note">
          <I n="lock" cls="sm" />
          <span>O seu papel na equipe só permite acompanhar a fila: quem despacha e cancela pedidos é o administrador da plataforma.</span>
        </p>
      )}

      <AdminFilterBar
        search={
          <AdminSearchInput
            value={text}
            onSearch={(value) => {
              setText(value);
              setPage(1);
            }}
            placeholder="Buscar por número, criador ou item"
            label="Buscar pedidos"
          />
        }
        searchLabel="Buscar pedidos"
        filters={filters}
        values={{ status }}
        onChange={(patch) => {
          if (patch.status !== undefined) setStatus(patch.status as OrderStatus | "all");
          setPage(1);
        }}
        onClear={() => {
          setStatus("all");
          setPage(1);
        }}
        compact
        trailing={<AdminRefreshButton iconOnly onClick={() => void list.refetch()} loading={list.isFetching} />}
      />

      <AdminSection flush>
        <AdminTable
          caption="Pedidos de produtos físicos"
          columns={columns}
          rows={list.data?.data}
          rowKey={(order) => order.id}
          loading={list.isLoading}
          refreshing={list.isFetching && !list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
          empty={
            q || status !== "all"
              ? { title: "Nenhum pedido encontrado", description: "Nada combina com a busca ou com o filtro." }
              : { title: "Nenhum pedido ainda", description: "Os pedidos vêm da API, que ainda não tem essas rotas. Enquanto isso a fila fica vazia." }
          }
          footer={meta ? <AdminPager page={meta.page} perPage={meta.per_page} total={meta.total} onPageChange={setPage} disabled={list.isFetching} /> : undefined}
        />
      </AdminSection>

      <OrderDrawer
        order={list.data?.data.find((order) => order.id === openId) ?? null}
        canManage={canManage}
        onClose={() => setOpenId(null)}
        onAct={(order, kind) => {
          setOpenId(null);
          const next = ORDER_NEXT[order.status];
          if (kind === "cancel") setAction({ order, kind: "cancel" });
          else if (next) setAction({ order, kind: "advance", to: next });
        }}
        canCancel={(order) => canManage && orderCanBeCanceled(order.status)}
      />

      {action && <OrderActionDialog action={action} onClose={() => setAction(null)} />}
    </AdminPage>
  );
}
