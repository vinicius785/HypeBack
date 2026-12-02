import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { AdminBadge, AdminConfirmDialog, adminToast, type AdminConfirmValues } from "@/components/admin/platform";
import { adminKeys } from "@/hooks/admin/admin-query-keys";
import { ADMIN_TEAM_RESOURCE, useAdminSetPlatformRole } from "@/hooks/admin/use-admin-team";
import type { AdminPlatformRole, AdminPlatformRoleInfo } from "@/shared/admin-platform.types";

import { describeTeamError, ROLE_FALLBACK_LABEL, ROLE_TONE, teamErrorOutdatesScreen } from "./team-labels";

import "@/styles/admin-team.css";

/** A conta que vai receber (ou perder) o papel. */
export interface TeamTarget {
  id: number;
  name: string;
  email: string;
  /** `null` = ainda não é da equipe. */
  role: AdminPlatformRole | null;
}

export function RoleChoices({
  roles,
  value,
  current,
  disabled,
  onChange,
}: {
  roles: readonly AdminPlatformRoleInfo[];
  value: AdminPlatformRole | null | undefined;
  current: AdminPlatformRole | null;
  disabled: boolean;
  onChange: (role: AdminPlatformRole | null) => void;
}) {
  const name = useId();
  return (
    <fieldset className="adm-team-choices" disabled={disabled}>
      <legend>Papel na equipe</legend>
      {roles.map((role) => (
        <label key={role.role} className="adm-team-choice" data-checked={value === role.role ? "true" : undefined}>
          <input
            type="radio"
            name={name}
            checked={value === role.role}
            onChange={() => onChange(role.role)}
          />
          <span>
            <b>
              {role.label}
              {current === role.role ? <em> · papel atual</em> : null}
            </b>
            <small>{role.description}</small>
          </span>
        </label>
      ))}
      {current !== null ? (
        <label className="adm-team-choice" data-danger="true" data-checked={value === null ? "true" : undefined}>
          <input type="radio" name={name} checked={value === null} onChange={() => onChange(null)} />
          <span>
            <b>Tirar da equipe</b>
            <small>A conta continua existindo, mas perde o acesso ao Admin.</small>
          </span>
        </label>
      ) : null}
    </fieldset>
  );
}

/**
 * Troca ou tira o papel de uma pessoa que já é da equipe (entrar na equipe é por convite: `AdminTeamInviteDialog`).
 * Um só diálogo (motivo obrigatório, erro do servidor dentro dele); a confirmação só habilita com um papel diferente do atual.
 */
export function AdminTeamRoleDialog({
  target,
  roles,
  onClose,
}: {
  target: TeamTarget;
  roles: readonly AdminPlatformRoleInfo[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const account = target;
  const [role, setRole] = useState<AdminPlatformRole | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const mutation = useAdminSetPlatformRole(account.id);

  const removing = role === null;
  const unchanged = role === undefined || role === account.role;
  const label = (value: AdminPlatformRole) => roles.find((entry) => entry.role === value)?.label ?? ROLE_FALLBACK_LABEL[value];

  const confirm = ({ reason }: AdminConfirmValues) => {
    if (role === undefined) return;
    setError(null);
    mutation.mutate(
      { role, reason },
      {
        onSuccess: () => {
          adminToast.success(role === null ? "Pessoa tirada da equipe." : `Papel definido: ${label(role)}.`);
          onClose();
        },
        onError: (failure) => {
          setError(describeTeamError(failure));
          if (teamErrorOutdatesScreen(failure)) {
            void queryClient.invalidateQueries({ queryKey: adminKeys.resource(ADMIN_TEAM_RESOURCE) });
          }
        },
      },
    );
  };

  return (
    <AdminConfirmDialog
      open
      eyebrow={`Equipe · ${account.email}`}
      title={`Papel de ${target.name}`}
      description="A mudança vale na hora, sem a pessoa precisar sair e entrar de novo."
      tone={removing ? "danger" : "neutral"}
      confirmLabel={removing ? "Tirar da equipe" : "Salvar papel"}
      pendingLabel="Salvando…"
      pending={mutation.isPending}
      confirmDisabled={unchanged}
      error={error}
      onConfirm={confirm}
      onClose={onClose}
    >
      <RoleChoices roles={roles} value={role} current={account.role} disabled={mutation.isPending} onChange={setRole} />
      {role !== undefined && role !== null ? (
        <p className="adm-team-summary">
          <AdminBadge tone={ROLE_TONE[role]}>{label(role)}</AdminBadge>
        </p>
      ) : null}
    </AdminConfirmDialog>
  );
}
