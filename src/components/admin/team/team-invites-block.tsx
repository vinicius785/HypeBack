import { useState } from "react";

import { AdminBadge, AdminConfirmDialog, AdminSection, adminToast, type AdminConfirmValues } from "@/components/admin/platform";
import {
  useAdminCancelTeamInvite,
  useAdminPlatformInvites,
  useAdminResendTeamInvite,
} from "@/hooks/admin/use-admin-team";
import { formatDate } from "@/lib/admin/format";
import type { AdminPlatformInvite } from "@/shared/admin-platform.types";

import { describeTeamError, ROLE_TONE } from "./team-labels";

import "@/styles/admin-team.css";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "vence hoje" / "vence amanhã" / "vence em 2 dias" / "vencido"; sem data válida, nada. */
export function inviteExpiry(expiresAt: string, now: number = Date.now()): string {
  const time = new Date(expiresAt).getTime();
  if (Number.isNaN(time)) return "";
  const left = time - now;
  if (left <= 0) return "vencido";
  if (left < DAY_MS) return "vence hoje";
  if (left < 2 * DAY_MS) return "vence amanhã";
  return `vence em ${Math.ceil(left / DAY_MS)} dias`;
}

function CancelInviteDialog({ invite, onClose }: { invite: AdminPlatformInvite; onClose: () => void }) {
  const cancel = useAdminCancelTeamInvite();
  const [error, setError] = useState<string | null>(null);
  const confirm = ({ reason }: AdminConfirmValues) => {
    setError(null);
    cancel.mutate(
      { id: invite.id, reason },
      {
        onSuccess: () => {
          adminToast.success("Convite cancelado.");
          onClose();
        },
        onError: (failure) => setError(describeTeamError(failure)),
      },
    );
  };
  return (
    <AdminConfirmDialog
      open
      eyebrow={`Equipe · ${invite.email}`}
      title="Cancelar convite"
      description="A pessoa não poderá mais aceitar este convite. Você pode convidar de novo depois."
      tone="danger"
      confirmLabel="Cancelar convite"
      pendingLabel="Cancelando…"
      pending={cancel.isPending}
      error={error}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}

/** Situação do convite: vencido pede "Reenviar" (renova o prazo); os outros esperam a pessoa aceitar ou criar a conta. */
function inviteStatus(invite: AdminPlatformInvite): { tone: "muted" | "bad"; label: string } {
  if (inviteExpiry(invite.expires_at) === "vencido") return { tone: "bad", label: "Vencido" };
  return { tone: "muted", label: invite.has_account ? "Aguardando aceite" : "Sem conta ainda" };
}

/** Um convite como cartão: quem é, papel e situação, quando foi enviado e quando vence, e as duas ações à vista. */
function InviteCard({
  invite,
  resending,
  onResend,
  onCancel,
}: {
  invite: AdminPlatformInvite;
  resending: boolean;
  onResend: () => void;
  onCancel: () => void;
}) {
  const status = inviteStatus(invite);
  return (
    <li className="adm-invite">
      <div className="adm-invite-top">
        <span className="adm-invite-av" aria-hidden="true">
          {invite.email.charAt(0).toUpperCase()}
        </span>
        <div>
          <b title={invite.email}>{invite.email}</b>
          <small>{invite.invited_by?.name ? `Convidado por ${invite.invited_by.name}` : "Convite da equipe"}</small>
        </div>
      </div>
      <div className="adm-invite-tags">
        <AdminBadge tone={ROLE_TONE[invite.role]}>{invite.role_label}</AdminBadge>
        <AdminBadge tone={status.tone}>{status.label}</AdminBadge>
      </div>
      <dl className="adm-invite-meta">
        <div>
          <dt>Enviado em</dt>
          <dd>{formatDate(invite.created_at)}</dd>
        </div>
        <div>
          <dt>Prazo</dt>
          <dd>{inviteExpiry(invite.expires_at) || "—"}</dd>
        </div>
      </dl>
      <div className="adm-invite-act">
        <button type="button" className="btn out adm-btn-sm" disabled={resending} aria-label={`Reenviar convite para ${invite.email}`} onClick={onResend}>
          {resending ? "Reenviando…" : "Reenviar"}
        </button>
        <button type="button" className="adm-textbtn" aria-label={`Cancelar convite de ${invite.email}`} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </li>
  );
}

/**
 * Convites pendentes para a equipe, em cartões. Só o administrador vê o bloco; sem convites (ou enquanto a API ainda não tem
 * a rota), não aparece nada.
 */
export function TeamInvitesBlock({ enabled }: { enabled: boolean }) {
  const query = useAdminPlatformInvites({ enabled });
  const resend = useAdminResendTeamInvite();
  const [cancelling, setCancelling] = useState<AdminPlatformInvite | null>(null);
  const invites = query.data ?? [];
  if (!enabled || invites.length === 0) return null;

  const resendInvite = (invite: AdminPlatformInvite) =>
    resend.mutate(
      { id: invite.id },
      {
        onSuccess: (result) =>
          result.email_sent
            ? adminToast.success(`Convite reenviado para ${invite.email}.`)
            : adminToast.error("O prazo foi renovado, mas o e-mail não saiu. Tente de novo."),
        onError: (failure) => adminToast.error(describeTeamError(failure)),
      },
    );

  return (
    <AdminSection title="Convites pendentes" description="Pessoas convidadas que ainda não aceitaram. O convite vence em 72 horas.">
      <ul className="adm-invite-grid" aria-label="Convites pendentes">
        {invites.map((invite) => (
          <InviteCard
            key={invite.id}
            invite={invite}
            resending={resend.isPending && resend.variables?.id === invite.id}
            onResend={() => resendInvite(invite)}
            onCancel={() => setCancelling(invite)}
          />
        ))}
      </ul>
      {cancelling ? <CancelInviteDialog invite={cancelling} onClose={() => setCancelling(null)} /> : null}
    </AdminSection>
  );
}
