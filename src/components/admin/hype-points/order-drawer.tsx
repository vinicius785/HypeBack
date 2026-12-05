import { useId, useState } from "react";

import {
  AdminBadge,
  AdminConfirmDialog,
  AdminDrawer,
  AdminKeyValueList,
  adminErrorMessage,
  adminToast,
  type AdminKeyValueItem,
} from "@/components/admin/platform";
import { useOrderChange } from "@/hooks/admin/use-admin-orders";
import { formatDateTime, formatInt } from "@/lib/admin/format";
import { ORDER_NEXT, type Order, type OrderAdvanceTo } from "@/shared/orders.types";

import { ORDER_ADVANCE_LABEL, ORDER_DONE_LABEL, ORDER_STATUS_LABEL, ORDER_STATUS_TONE, addressLines } from "./order-format";

import "@/styles/admin-hype-points.css";

/** O que a pessoa pediu para fazer com o pedido; o diálogo confirma antes de gravar. */
export type OrderAction =
  | { order: Order; kind: "advance"; to: OrderAdvanceTo }
  | { order: Order; kind: "cancel" };

interface OrderDrawerProps {
  order: Order | null;
  canManage: boolean;
  canCancel: (order: Order) => boolean;
  onClose: () => void;
  onAct: (order: Order, kind: "advance" | "cancel") => void;
}

/** Painel lateral do pedido: o que foi pedido, para quem vai e por onde já passou. */
export function OrderDrawer({ order, canManage, canCancel, onClose, onAct }: OrderDrawerProps) {
  const next = order ? ORDER_NEXT[order.status] : null;

  const items: AdminKeyValueItem[] = order
    ? [
        { label: "Item", value: order.item.title },
        { label: "Criador", value: order.creator.name, hint: order.creator.email },
        { label: "Telefone", value: order.creator.phone },
        { label: "Custo", value: `${formatInt(order.cost_points)} pontos`, hint: "O frete já está incluso." },
        { label: "Status", value: <AdminBadge tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</AdminBadge> },
        { label: "Feito em", value: formatDateTime(order.placed_at) },
        ...(order.tracking ? [{ label: "Rastreio", value: order.tracking.code, hint: order.tracking.carrier }] : []),
        ...(order.cancel_reason ? [{ label: "Motivo do cancelamento", value: order.cancel_reason }] : []),
        ...(order.refunded_points ? [{ label: "Pontos devolvidos", value: `${formatInt(order.refunded_points)} pontos` }] : []),
      ]
    : [];

  return (
    <AdminDrawer
      open={!!order}
      onClose={onClose}
      title={order ? `Pedido ${order.number}` : "Pedido"}
      description={order ? order.item.title : undefined}
      size="md"
      footer={
        order && canManage && (next || canCancel(order)) ? (
          <>
            {canCancel(order) && (
              <button type="button" className="btn out" onClick={() => onAct(order, "cancel")}>
                Cancelar pedido
              </button>
            )}
            {next && (
              <button type="button" className="btn" onClick={() => onAct(order, "advance")}>
                {ORDER_ADVANCE_LABEL[next]}
              </button>
            )}
          </>
        ) : (
          <button type="button" className="btn out" onClick={onClose}>
            Fechar
          </button>
        )
      }
    >
      {order && (
        <div className="adm-hp-ord-detail">
          <AdminKeyValueList items={items} />

          <section>
            <h4>Endereço de entrega</h4>
            {/* Três casos, não dois: quem não pode ver, quem pode e tem, e quem pode e o pedido veio sem endereço —
                juntar os dois últimos diria ao administrador que só o administrador vê o que ele não está vendo. */}
            {!canManage ? (
              <p className="adm-hp-ord-hidden">Endereço é onde o criador recebe a encomenda, não um contato: só o administrador da plataforma vê.</p>
            ) : order.address ? (
              <p className="adm-hp-ord-addr">
                {addressLines(order.address).map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </p>
            ) : (
              <p className="adm-hp-ord-hidden">Este pedido veio sem endereço.</p>
            )}
          </section>

          {order.history.length > 0 && (
            <section>
              <h4>Histórico</h4>
              <ul className="adm-hp-ord-hist">
                {order.history.map((event) => (
                  <li key={`${event.at}-${event.label}`}>
                    <span>{event.label}</span>
                    <small>{formatDateTime(event.at)}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </AdminDrawer>
  );
}

/** Confirma a mudança: separar, enviar (com o rastreio), marcar entregue ou cancelar devolvendo os pontos. */
export function OrderActionDialog({ action, onClose }: { action: OrderAction; onClose: () => void }) {
  const { order } = action;
  const change = useOrderChange();
  const [error, setError] = useState<string | null>(null);
  const [carrier, setCarrier] = useState(order.tracking?.carrier ?? "");
  const [code, setCode] = useState(order.tracking?.code ?? "");
  const ids = { carrier: useId(), code: useId() };

  const canceling = action.kind === "cancel";
  const shipping = action.kind === "advance" && action.to === "shipped";
  const trackingReady = carrier.trim().length > 1 && code.trim().length > 3;

  const run = (reason: string) => {
    setError(null);
    change.mutate(
      {
        id: order.id,
        change: canceling
          ? { kind: "cancel", reason }
          : { kind: "advance", to: action.to, tracking: shipping ? { carrier: carrier.trim(), code: code.trim() } : undefined },
      },
      {
        onSuccess: () => {
          adminToast.success(
            action.kind === "cancel"
              ? `Pedido cancelado. ${formatInt(order.cost_points)} pontos voltaram para o criador.`
              : `Pedido ${order.number} ${ORDER_DONE_LABEL[action.to]}.`,
          );
          onClose();
        },
        onError: (failure) => setError(adminErrorMessage(failure, "Não foi possível mudar o pedido. Tente novamente.")),
      },
    );
  };

  const title = canceling
    ? "Cancelar este pedido?"
    : action.to === "processing"
      ? "Separar este pedido?"
      : action.to === "shipped"
        ? "Marcar como enviado?"
        : "Marcar como entregue?";

  return (
    <AdminConfirmDialog
      open
      tone={canceling ? "danger" : "neutral"}
      eyebrow={`${order.number} · ${order.item.title}`}
      title={title}
      description={canceling ? undefined : `Para ${order.creator.name}.`}
      consequences={
        canceling
          ? [
              `O criador recebe de volta os ${formatInt(order.cost_points)} pontos que gastou.`,
              "O pedido para de aparecer na fila de despacho.",
              "O criador é avisado com o motivo que você escrever.",
            ]
          : undefined
      }
      confirmLabel={canceling ? "Cancelar pedido" : ORDER_ADVANCE_LABEL[action.to]}
      cancelLabel="Voltar"
      pending={change.isPending}
      pendingLabel="Gravando…"
      error={error}
      reason={canceling ? { label: "Motivo do cancelamento (o criador vê este texto)", placeholder: "Explique por que o pedido não vai ser enviado" } : false}
      confirmDisabled={shipping && !trackingReady}
      dirty={shipping && (carrier.length > 0 || code.length > 0)}
      onClose={onClose}
      onConfirm={({ reason }) => run(reason ?? "")}
    >
      {shipping && (
        <>
          <p className="adm-hp-ord-hint">O criador recebe o código para acompanhar a entrega: os dois campos são obrigatórios.</p>
          <div className="adm-field">
            <label htmlFor={ids.carrier}>Transportadora</label>
            <input
              id={ids.carrier}
              className="adm-input"
              data-adm-autofocus
              placeholder="Ex.: Correios"
              value={carrier}
              readOnly={change.isPending}
              autoComplete="off"
              onChange={(event) => setCarrier(event.target.value)}
            />
          </div>
          <div className="adm-field">
            <label htmlFor={ids.code}>Código de rastreio</label>
            <input
              id={ids.code}
              className="adm-input"
              placeholder="Ex.: BR123456789BR"
              value={code}
              readOnly={change.isPending}
              autoComplete="off"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </div>
        </>
      )}
    </AdminConfirmDialog>
  );
}
