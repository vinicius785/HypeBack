import { useState } from "react";

import {
  AdminActionMenu,
  AdminBadge,
  AdminConfirmDialog,
  AdminEntityCell,
  AdminSection,
  AdminTable,
  adminToast,
  type AdminConfirmValues,
  type AdminTableColumn,
} from "@/components/admin/platform";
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

/**
 * Convites pendentes para a equipe, na mesma tabela da equipe (pessoa, papel, status) e com as ações no menu "⋯": reenviar e
 * cancelar. Só o administrador vê o bloco; sem convites (ou enquanto a API ainda não tem a rota), não aparece nada.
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

  const columns: AdminTableColumn<AdminPlatformInvite>[] = [
    {
      key: "person",
      header: "Convidado",
      width: "minmax(0, 2fr)",
      primary: true,
      cell: (invite) => (
        <AdminEntityCell name={invite.email} subtitle={invite.invited_by?.name ? `Convidado por ${invite.invited_by.name}` : undefined} size={36} />
      ),
    },
    {
      key: "role",
      header: "Papel",
      width: "minmax(0, 1fr)",
      cell: (invite) => <AdminBadge tone={ROLE_TONE[invite.role]}>{invite.role_label}</AdminBadge>,
    },
    {
      key: "status",
      header: "Status",
      width: "170px",
      cell: (invite) => {
        const status = inviteStatus(invite);
        return <AdminBadge tone={status.tone}>{status.label}</AdminBadge>;
      },
    },
    {
      key: "expires",
      header: "Prazo",
      width: "130px",
      hideBelow: "md",
      cell: (invite) => inviteExpiry(invite.expires_at) || "—",
    },
  ];

  return (
    <AdminSection flush title="Convites pendentes" description="Pessoas convidadas que ainda não aceitaram. O convite vence em 72 horas.">
      <AdminTable
        caption="Convites pendentes"
        columns={columns}
        rows={invites}
        rowKey={(invite) => invite.id}
        rowActions={(invite) => (
          <AdminActionMenu
            iconOnly
            variant="ghost"
            ariaLabel={`Ações do convite de ${invite.email}`}
            items={[
              { id: "resend", label: "Reenviar convite", icon: "send", onSelect: () => resendInvite(invite) },
              { id: "cancel", label: "Cancelar convite", icon: "x", tone: "danger", onSelect: () => setCancelling(invite) },
            ]}
          />
        )}
      />
      {cancelling ? <CancelInviteDialog invite={cancelling} onClose={() => setCancelling(null)} /> : null}
    </AdminSection>
  );
}
