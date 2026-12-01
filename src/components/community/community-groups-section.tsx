import { useState } from "react";

import { GroupsTab } from "@/components/campaign-tabs/groups-tab";
import { CampaignSelect } from "./campaign-select";
import { entryModeLabel } from "@/components/campaign-tabs/group-entry-options";
import { Av, I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";
import { useWorkspacePermissions } from "@/contexts/workspace-context";
import { COMMUNITY_CAMPAIGN_LIMIT, type CommunityGroupRow } from "@/hooks/use-community-groups";

type CommunityGroups = {
  rows: CommunityGroupRow[];
  truncated: boolean;
  isLoading: boolean;
};

const members = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "participante" : "participantes"}`;

/** Escolha da campanha na barra da Comunidade; vazio = visão geral de todas as campanhas. */
export function CommunityCampaignPicker({ value, onChange, rows, tabIndex }: { value: string; onChange: (campaignId: string) => void; rows: CommunityGroupRow[]; tabIndex?: number }) {
  return (
    <CampaignSelect
      options={rows.map((row) => ({ id: row.campaignId, title: row.campaignTitle }))}
      value={value}
      onChange={onChange}
      placeholder="Todas as campanhas"
      allLabel="Todas as campanhas"
      ariaLabel="Campanha dos grupos"
      tabIndex={tabIndex}
    />
  );
}

/** "Criar novo grupo", na ponta da barra da Comunidade: pede a campanha (as que ainda não têm grupo) e abre a dela. */
export function CommunityNewGroup({ rows, onPick }: { rows: CommunityGroupRow[]; onPick: (campaignId: string) => void }) {
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState("");
  const options = rows.filter((row) => row.groups !== undefined && row.groups.length === 0);
  const close = () => {
    setPicking(false);
    setTarget("");
  };
  return (
    <div className="cmg-new" role="group" aria-label="Novo grupo">
      <div className={`cmg-x${picking ? "" : " open"}`} aria-hidden={picking}>
        <div className="cmg-xi">
          <button type="button" className="btn" tabIndex={picking ? -1 : 0} onClick={() => setPicking(true)}>
            <I n="plus" cls="sm" />
            Criar novo grupo
          </button>
        </div>
      </div>
      <div className={`cmg-x cmg-x-form${picking ? " open" : ""}`} aria-hidden={!picking}>
        <div className="cmg-xi">
          <CampaignSelect
            options={(options.length > 0 ? options : rows).map((row) => ({ id: row.campaignId, title: row.campaignTitle }))}
            value={target}
            onChange={setTarget}
            placeholder="Em qual campanha?"
            ariaLabel="Campanha do novo grupo"
            tabIndex={picking ? 0 : -1}
          />
          <button type="button" className="btn" tabIndex={picking ? 0 : -1} disabled={!target} onClick={() => onPick(target)}>
            Continuar
          </button>
          <button type="button" className="btn out" tabIndex={picking ? 0 : -1} onClick={close}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="ov-empty big lvx-em">
      <span>
        <I n={icon} />
      </span>
      <b>{title}</b>
      <small>{text}</small>
    </div>
  );
}

/**
 * Grupos da comunidade, dentro da aba Comunidade do menu. Sem campanha escolhida mostra todas de uma vez (um cartão por
 * campanha); com uma escolhida abre a tela completa dela (`GroupsTab`, a mesma que ficava dentro da gestão da campanha).
 */
export function CommunityGroupsSection({ campaignId, onSelectCampaign, data }: { campaignId: string; onSelectCampaign: (id: string) => void; data: CommunityGroups }) {
  const permissions = useWorkspacePermissions();

  if (!permissions.campaigns_read) {
    return <Empty icon="lock" title="Sem acesso aos grupos" text="Você não tem permissão para ver as campanhas deste workspace." />;
  }
  if (campaignId) {
    return (
      <div className="cmg">
        <GroupsTab key={campaignId} campaignId={campaignId} canWrite={permissions.campaigns_write} />
      </div>
    );
  }
  if (data.isLoading && data.rows.length === 0) return <Empty icon="users" title="Carregando grupos…" text="Buscando os grupos das suas campanhas." />;
  if (data.rows.length === 0) {
    return <Empty icon="users" title="Nenhuma campanha ainda" text="Cada campanha tem o seu grupo da comunidade. Crie uma campanha para começar." />;
  }

  // Só os grupos que existem (uma linha por grupo); campanhas sem grupo ficam para o "Criar novo grupo".
  const existing = data.rows.flatMap((row) => (row.groups ?? []).map((group) => ({ row, group })));
  const withoutGroup = data.rows.filter((row) => row.groups !== undefined && row.groups.length === 0);

  return (
    <div className="cmg">
      <p className="cmg-count">
        <b>{existing.length}</b> {existing.length === 1 ? "grupo" : "grupos"}
        {withoutGroup.length > 0 ? <> · {withoutGroup.length} {withoutGroup.length === 1 ? "campanha sem grupo" : "campanhas sem grupo"}</> : null}
      </p>
      {existing.length === 0 ? (
        <Empty icon="users" title="Nenhum grupo ainda" text={permissions.campaigns_write ? "Crie o primeiro grupo da comunidade numa das suas campanhas." : "Ainda não há grupos nas campanhas deste workspace."} />
      ) : (
        <ul className="cmg-list">
          {existing.map(({ row, group }, index) => (
            <li key={`${row.campaignId}-${group.id}`} style={{ "--i": index } as React.CSSProperties}>
              <button type="button" className="cmg-card" onClick={() => onSelectCampaign(row.campaignId)}>
                <span className="cmg-cover">
                  {group.cover_url ? <img src={getUploadUrl(group.cover_url)} alt="" /> : <Av name={group.name} size={64} />}
                </span>
                <span className="cmg-body">
                  <b>{group.name}</b>
                  <small>{row.campaignTitle}</small>
                  <span className="cmg-meta">
                    <em>
                      <I n="users" cls="sm" />
                      {members(group.members_count)}
                    </em>
                    <em>{entryModeLabel(group.auto_join_on_approval, group.auto_join_on_application)}</em>
                  </span>
                </span>
                <I n="chev" cls="sm" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {data.truncated ? <p className="cmg-note">Mostrando as {COMMUNITY_CAMPAIGN_LIMIT} primeiras campanhas. Escolha uma campanha na barra para ver as demais.</p> : null}
    </div>
  );
}
