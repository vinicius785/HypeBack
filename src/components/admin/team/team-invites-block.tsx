import { useState } from "react";

import { AdminBadge, AdminConfirmDialog, AdminSection, adminToast, type AdminConfirmValues } from "@/components/admin/platform";
import {
  useAdminCancelTeamInvite,
  useAdminPlatformInvites,
  useAdminResendTeamInvite,
} from "@/hooks/admin/use-admin-team";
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

function InviteRow({ invite, onCancel }: { invite: AdminPlatformInvite; onCancel: (invite: AdminPlatformInvite) => void }) {
  const resend = useAdminResendTeamInvite();
  const expiry = inviteExpiry(invite.expires_at);
  return (
    <li className="adm-team-inv">
      <span className="adm-team-inv-av" aria-hidden="true">
        {invite.email.charAt(0).toUpperCase()}
      </span>
      <div className="adm-team-inv-who">
        <b>{invite.email}</b>
        <small>
          {[invite.invited_by ? `Convidado por ${invite.invited_by}` : "", invite.has_account ? "já tem conta" : "ainda sem conta", expiry]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </div>
      <AdminBadge tone={ROLE_TONE[invite.role]}>{invite.role_label}</AdminBadge>
      <div className="adm-team-inv-act">
        <button
          type="button"
          className="adm-textbtn"
          disabled={resend.isPending}
          onClick={() =>
            resend.mutate(
              { id: invite.id },
              {
                onSuccess: (result) =>
                  result.email_sent ? adminToast.success(`Convite reenviado para ${invite.email}.`) : adminToast.error("O prazo foi renovado, mas o e-mail não saiu. Tente de novo."),
                onError: (failure) => adminToast.error(describeTeamError(failure)),
              },
            )
          }
        >
          {resend.isPending ? "Reenviando…" : "Reenviar"}
        </button>
        <button type="button" className="adm-textbtn" onClick={() => onCancel(invite)}>
          Cancelar
        </button>
      </div>
    </li>
  );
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

/**
 * Convites pendentes para a equipe, com reenviar e cancelar. Só o administrador vê o bloco; sem convites (ou enquanto a API
 * ainda não tem a rota), não aparece nada: a página não ganha um vazio a mais.
 */
export function TeamInvitesBlock({ enabled }: { enabled: boolean }) {
  const query = useAdminPlatformInvites({ enabled });
  const [cancelling, setCancelling] = useState<AdminPlatformInvite | null>(null);
  const invites = query.data ?? [];
  if (!enabled || invites.length === 0) return null;
  return (
    <AdminSection title="Convites pendentes" description="Pessoas convidadas que ainda não aceitaram. O convite vence em 72 horas.">
      <ul className="adm-team-invs" aria-label="Convites pendentes">
        {invites.map((invite) => (
          <InviteRow key={invite.id} invite={invite} onCancel={setCancelling} />
        ))}
      </ul>
      {cancelling ? <CancelInviteDialog invite={cancelling} onClose={() => setCancelling(null)} /> : null}
    </AdminSection>
  );
}
