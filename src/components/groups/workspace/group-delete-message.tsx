import { AdminConfirmDialog } from "@/components/admin/platform";

import type { ChatMessage } from "./chat-message";

/** Confirmação de apagar uma mensagem do chat do grupo (moderação), igual nos grupos de campanha e nos do Admin. */
export function GroupDeleteMessage({
  message,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  message: ChatMessage;
  pending: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <AdminConfirmDialog
      open
      tone="danger"
      eyebrow={`Mensagem de ${message.author.name}`}
      title="Apagar esta mensagem?"
      description="A mensagem some do chat para todos os participantes. Esta ação não pode ser desfeita."
      reason={false}
      confirmLabel="Apagar"
      pending={pending}
      pendingLabel="Apagando…"
      error={error}
      onConfirm={onConfirm}
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      {message.text ? <blockquote className="adm-com-quote">{message.text}</blockquote> : null}
    </AdminConfirmDialog>
  );
}
