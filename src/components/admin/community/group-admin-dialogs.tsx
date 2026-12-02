import { useId, type ReactNode } from "react";

import { adminErrorMessage, adminToast } from "@/components/admin/platform";
import {
  AccessPicker,
  CoverPicker,
  NameDescRules,
  OfficialSwitch,
  PvOverlay,
  useGroupForm,
} from "@/components/groups/pv-group";
import { I } from "@/components/prototype/ui";
import { useUpdateGroup, useUploadGroupCover } from "@/hooks/use-groups";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityGroupDetail } from "@/shared/types";

import "@/styles/admin-community.css";

/** Casca dos diálogos de apoio do grupo (editar, moderadores, publicações): título, fechar e o corpo que rola. */
export function GroupSideDialog({
  eyebrow,
  title,
  busy = false,
  onClose,
  footer,
  children,
}: {
  eyebrow: string;
  title: string;
  busy?: boolean;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <PvOverlay onClose={onClose} busy={busy} className="wide gpd" labelledBy={titleId}>
      <div className="sh-h cm-h">
        <div>
          <small>{eyebrow}</small>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="round" onClick={onClose} disabled={busy} aria-label="Fechar">
          <I n="x" cls="sm" />
        </button>
      </div>
      <div className="gpx-db swp">{children}</div>
      {footer ? <div className="cm-f">{footer}</div> : null}
    </PvOverlay>
  );
}

/**
 * Editar o grupo: capa, nome, descrição, regras, quem pode entrar (inclui "Só por convite") e o selo Oficial. Tudo salva junto
 * em "Salvar alterações".
 */
export function GroupEditDialog({ group, onClose }: { group: CommunityGroupDetail; onClose: () => void }) {
  const updateMutation = useUpdateGroup(group.id);
  const uploadCover = useUploadGroupCover();
  const f = useGroupForm({
    name: group.name,
    description: group.description,
    rules: group.rules,
    required_level: group.required_level,
    required_hype_points: group.required_hype_points,
    entry_locked: group.entry_locked,
    is_official: group.is_official,
    cover: getUploadUrl(group.cover_url) ?? null,
  });
  const saving = updateMutation.isPending || uploadCover.isPending;

  const save = async () => {
    f.setTried(true);
    if (Object.keys(f.errors).length > 0) {
      f.focusFirstError();
      adminToast.error("Corrija os campos destacados antes de continuar.");
      return;
    }
    const values = f.payload();
    try {
      let newCover: string | undefined;
      if (f.coverFile) {
        try {
          newCover = (await uploadCover.mutateAsync(f.coverFile)).url;
        } catch {
          adminToast.warning("Não foi possível enviar a capa; salvando sem alterá-la.");
        }
      }
      await updateMutation.mutateAsync({
        name: values.name,
        description: values.description,
        is_official: values.is_official,
        rules: values.rules,
        required_level: values.required_level,
        required_hype_points: values.required_hype_points,
        // Só vai quando a entrada mudou (trancou ou destrancou): salvar o resto não depende do campo.
        ...(values.entry_locked !== (group.entry_locked === true) ? { entry_locked: values.entry_locked } : {}),
        ...(newCover !== undefined ? { cover_url: newCover } : {}),
      });
      adminToast.success("Alterações salvas");
      onClose();
    } catch (err) {
      adminToast.error(adminErrorMessage(err, "Não foi possível salvar."));
    }
  };

  return (
    <GroupSideDialog
      eyebrow={`Grupo · ${group.name}`}
      title="Editar grupo"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn out" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={() => void save()} disabled={saving}>
            <I n="check" cls="sm" />
            {saving ? "Salvando…" : "Salvar alterações"}
          </button>
        </>
      }
    >
      <div className="gpx-ff">
        <div className="gpx-s0">
          <CoverPicker f={f} label="Capa do grupo" />
          <NameDescRules f={f} className="gpx-sf" />
        </div>
        <AccessPicker f={f} />
        <OfficialSwitch f={f} className="gpx-sw" />
      </div>
    </GroupSideDialog>
  );
}
