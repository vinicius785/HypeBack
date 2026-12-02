import { useState } from "react";

import { AdminConfirmDialog, adminToast, type AdminConfirmValues } from "@/components/admin/platform";
import { useAdminInviteTeamMember } from "@/hooks/admin/use-admin-team";
import type { AdminPlatformRole, AdminPlatformRoleInfo } from "@/shared/admin-platform.types";

import { describeTeamError } from "./team-labels";
import { RoleChoices } from "./team-role-dialog";

import "@/styles/admin-team.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Adicionar pessoa": convida por e-mail, tenha a pessoa conta ou não (a API sabe e manda o e-mail certo). Ela entra no
 * painel com aquele e-mail e aceita; só então ganha o papel.
 */
export function AdminTeamInviteDialog({
  roles,
  onClose,
}: {
  roles: readonly AdminPlatformRoleInfo[];
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminPlatformRole | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const mutation = useAdminInviteTeamMember();

  const cleanEmail = email.trim().toLowerCase();
  const valid = EMAIL_RE.test(cleanEmail);

  const confirm = ({ reason }: AdminConfirmValues) => {
    if (!valid || !role) return;
    setError(null);
    mutation.mutate(
      { email: cleanEmail, role, reason },
      {
        onSuccess: (result) => {
          if (result.email_sent) adminToast.success(`Convite enviado para ${cleanEmail}.`);
          else adminToast.error("O convite foi criado, mas o e-mail não saiu. Use “Reenviar” em Convites pendentes.");
          onClose();
        },
        onError: (failure) => setError(describeTeamError(failure)),
      },
    );
  };

  return (
    <AdminConfirmDialog
      open
      eyebrow="Equipe da plataforma"
      title="Convidar pessoa para a equipe"
      description="A pessoa recebe um e-mail e aceita o convite ao entrar no Backoffice com esse mesmo e-mail (se ainda não tiver conta, cria uma). Só então ganha acesso ao Admin."
      confirmLabel="Enviar convite"
      pendingLabel="Enviando…"
      pending={mutation.isPending}
      confirmDisabled={!valid || !role}
      error={error}
      dirty={email.trim() !== ""}
      onConfirm={confirm}
      onClose={onClose}
    >
      <div className="adm-field">
        <label htmlFor="team-invite-email">E-mail</label>
        <input
          id="team-invite-email"
          className="adm-input"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoFocus
          maxLength={254}
          placeholder="nome@empresa.com"
          value={email}
          disabled={mutation.isPending}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <RoleChoices roles={roles} value={role} current={null} disabled={mutation.isPending} onChange={setRole} />
    </AdminConfirmDialog>
  );
}
