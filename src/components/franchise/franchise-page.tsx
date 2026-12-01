import { useEffect, useMemo, useState, type ReactNode } from "react";

import { CampaignCard, CampaignRow } from "@/components/campaign-card";
import { FranchiseCampaignView } from "./franchise-campaign-view";
import { InviteModal, type InvitePayload } from "@/components/workspace-settings/invite-modal";
import { TeamTab } from "@/components/workspace-settings/team-tab";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { CreateUnitDialog } from "./create-unit-dialog";
import { RemoveUnitDialog } from "./remove-unit-dialog";
import { UnitPicker } from "./unit-picker";
import { FranchiseMockSwitch } from "./franchise-mock-switch";
import { FRANCHISE_HAS_REPORTS, FRANCHISE_HAS_TEAM_WRITE } from "@/shared/services/franchise";
import { PageContainer, PageHeader, PageTabs, PageToolbar, SearchInput, SortControl, ViewSwitcher } from "@/components/page/page-kit";
import { useFranchiseAccess, useFranchiseUnitCampaigns, useFranchiseUnitFinancial, useCreateFranchiseUnit, useRemoveFranchiseUnit, useFranchiseTeamMutations, useFranchiseUnitInvites, useFranchiseUnitReport, useFranchiseUnitTeam, useFranchiseUnits, type FranchiseSection } from "@/hooks/use-franchise";
import { formatBRLFromCents, formatInt } from "@/lib/admin/format";
import { FILTERS, FILTER_LABEL, SORT_OPTIONS, VIEW_OPTIONS, normalizeText, type FilterKey, type SortKey } from "@/lib/campaign-list-config";
import type { FranchiseUnit } from "@/shared/services/franchise";

import "@/styles/franchise.css";

/** As abas de situação da unidade: as mesmas da tela de Campanhas, menos Rascunhos. */
const FRANCHISE_FILTERS: readonly Exclude<FilterKey, "draft">[] = ["all", "active", "finished"];

const SECTIONS: ReadonlyArray<{ id: FranchiseSection; label: string }> = [
  { id: "campaigns", label: "Campanhas" },
  { id: "financial", label: "Financeiro" },
  { id: "team", label: "Equipe" },
  ...(FRANCHISE_HAS_REPORTS ? [{ id: "reports" as const, label: "Relatórios" }] : []),
];

const dateBR = (iso: string) => iso.split("-").reverse().join("/");

/** O que a tela mostra quando a API recusa (403) ou falha: só leitura, então nunca há o que tentar mudar. */
function errorText(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  return status === 403 ? "Sem permissão para ver esta unidade." : "Não foi possível carregar agora. Tente de novo em instantes.";
}

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="pv">
      <section className="fr-card">
        <header>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </header>
        {children}
      </section>
    </div>
  );
}

function State({ loading, error, empty, children }: { loading: boolean; error: unknown; empty?: string | false; children: ReactNode }) {
  if (loading) return <p className="fr-note" role="status">Carregando…</p>;
  if (error) return <p className="fr-note" role="alert">{errorText(error)}</p>;
  if (empty) return <p className="fr-note">{empty}</p>;
  return <>{children}</>;
}

/**
 * Campanhas da unidade: a MESMA tela de Campanhas do workspace (abas de situação com contagem, busca, ordenação, cartões ou
 * lista), só que para olhar: os cartões não abrem a campanha e não há "Nova campanha".
 */
function Campaigns({ unit, onOpen }: { unit: FranchiseUnit; onOpen: (campaignId: string) => void }) {
  const q = useFranchiseUnitCampaigns(unit.id);
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<Exclude<FilterKey, "draft">>("all");
  const [sort, setSort] = useState<SortKey>("recent");
  const [view, setView] = useState<"grid" | "list">("grid");

  const campaigns = q.data ?? [];
  // A marca-mãe só vê o que está no ar ou já terminou: sem rascunhos (nem a aba).
  const counts = useMemo(
    () => ({
      all: campaigns.length,
      active: campaigns.filter((c) => FILTERS.active(c.status)).length,
      finished: campaigns.filter((c) => FILTERS.finished(c.status)).length,
    }),
    [campaigns],
  );
  const shown = useMemo(() => {
    const needle = normalizeText(term.trim());
    const list = campaigns.filter((c) => FILTERS[status](c.status) && (!needle || normalizeText(c.title).includes(needle)));
    if (sort === "pending") list.sort((a, b) => (b.pending ?? 0) - (a.pending ?? 0));
    else if (sort === "name") list.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    else list.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    return list;
  }, [campaigns, term, status, sort]);

  if (q.isLoading) return <div className="pv"><p className="fr-note" role="status">Carregando campanhas…</p></div>;
  if (q.error) return <div className="pv"><p className="fr-note" role="alert">{errorText(q.error)}</p></div>;

  const brand = { name: unit.name, photo: undefined };
  return (
    <>
      <div className="pg-controls fr-controls">
        <PageTabs
          ariaLabel="Situação das campanhas"
          value={status}
          onChange={setStatus}
          items={FRANCHISE_FILTERS.map((key) => ({ id: key, label: FILTER_LABEL[key], count: counts[key] }))}
        />
        <PageToolbar>
          <SearchInput value={term} onChange={setTerm} placeholder="Pesquisar campanhas" label="Pesquisar campanhas" />
          <SortControl options={SORT_OPTIONS} value={sort} onChange={setSort} />
          <ViewSwitcher options={VIEW_OPTIONS} value={view} onChange={setView} />
        </PageToolbar>
      </div>

      {shown.length === 0 ? (
        <div className="pv">
          <p className="fr-empty">
            <b>{term.trim() ? `Nada encontrado para “${term.trim()}”` : "Nenhuma campanha por aqui"}</b>
            <span>{term.trim() ? "Confira a ortografia ou limpe a busca." : "Quando esta unidade tiver campanhas nesta situação, elas aparecem aqui."}</span>
          </p>
        </div>
      ) : view === "grid" ? (
        <div className="pv">
          <div className="cgrid">
            {shown.map((c, i) => (
              <CampaignCard key={c.id} readOnly onOpen={() => onOpen(c.id)} id={c.id} title={c.title} description={c.description} status={c.status} banner={c.banner} brand={brand} reach={c.reach} published={c.published} pending={c.pending} creators={c.creators} index={i} />
            ))}
          </div>
        </div>
      ) : (
        <div className="pv">
          <div className="clist">
            {shown.map((c, i) => (
              <CampaignRow key={c.id} readOnly onOpen={() => onOpen(c.id)} id={c.id} title={c.title} description={c.description} status={c.status} banner={c.banner} reach={c.reach} published={c.published} pending={c.pending} creators={c.creators} index={i} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function Financial({ unit }: { unit: FranchiseUnit }) {
  const q = useFranchiseUnitFinancial(unit.id);
  const d = q.data;
  return (
    <Card title="Financeiro" description={`${unit.name} · cada unidade paga com o próprio saldo.`}>
      <State loading={q.isLoading} error={q.error}>
        {d ? (
          <>
            <dl className="fr-figs">
              <div>
                <dt>Saldo da unidade</dt>
                <dd>{formatBRLFromCents(d.balance_cents)}</dd>
              </div>
              <div>
                <dt>Gasto em campanhas</dt>
                <dd>{formatBRLFromCents(d.spent_cents)}</dd>
              </div>
              <div>
                <dt>Comprometido</dt>
                <dd>{formatBRLFromCents(d.committed_cents)}</dd>
              </div>
            </dl>
            <h3 className="fr-sub">Movimentações</h3>
            <ul className="fr-rows">
              {d.entries.map((e) => (
                <li key={e.id}>
                  <div>
                    <b>{e.label}</b>
                    <small>{dateBR(e.at)}</small>
                  </div>
                  <span>{formatBRLFromCents(e.amount_cents)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </State>
    </Card>
  );
}

/**
 * Equipe da unidade: a MESMA lista da equipe de um workspace (com "Adicionar membro" e remover), porque aqui a marca-mãe pode
 * adicionar e remover pessoas. Atenção: a decisão original da API era "só leitura (escrita = 403)"; a equipe é a exceção, e a API
 * precisa liberar essas rotas para a marca-mãe.
 */
function Team({ unit }: { unit: FranchiseUnit }) {
  const members = useFranchiseUnitTeam(unit.id);
  const invites = useFranchiseUnitInvites(FRANCHISE_HAS_TEAM_WRITE ? unit.id : null);
  const { add, remove, cancelInvite } = useFranchiseTeamMutations(unit.id);
  const [inviteOpen, setInviteOpen] = useState(false);

  const submit = (p: InvitePayload) =>
    add.mutate(
      { email: p.email, role: p.role, ...(p.mode === "new" ? { name: p.name } : {}) },
      {
        onSuccess: (result) => {
          toast.success(result.pending ? "Convite enviado. A pessoa entra na equipe quando aceitar." : "Pessoa adicionada à equipe da unidade.");
          setInviteOpen(false);
        },
        onError: (e) => toast.error((e as Error).message || "Não foi possível adicionar agora."),
      },
    );

  return (
    <div className="pv">
      <TeamTab
        workspaceName={unit.name}
        members={members.data ?? []}
        loading={members.isLoading}
        error={!!members.error}
        onRetry={() => void members.refetch()}
        canInvite={FRANCHISE_HAS_TEAM_WRITE}
        canManagePermissions={false}
        canRemoveMember={(m) => FRANCHISE_HAS_TEAM_WRITE && m.role !== "owner"}
        removing={remove.isPending}
        pendingInvites={FRANCHISE_HAS_TEAM_WRITE ? (invites.data ?? []) : []}
        cancelingInvite={cancelInvite.isPending}
        onCancelInvite={(invite) =>
          cancelInvite.mutate(invite.id, {
            onSuccess: () => toast.success("Convite cancelado."),
            onError: (e) => toast.error((e as Error).message || "Não foi possível cancelar agora."),
          })
        }
        onInvite={() => setInviteOpen(true)}
        onEdit={() => undefined}
        onRemove={(m) =>
          remove.mutate(m.user_id, {
            onSuccess: () => toast.success(`${m.name.split(" ")[0]} removido da equipe.`),
            onError: (e) => toast.error((e as Error).message || "Não foi possível remover agora."),
          })
        }
      />
      {inviteOpen ? <InviteModal pending={add.isPending} canManagePermissions={false} forceNew={0} onClose={() => setInviteOpen(false)} onSubmit={submit} /> : null}
    </div>
  );
}

function Reports({ unit }: { unit: FranchiseUnit }) {
  const q = useFranchiseUnitReport(unit.id);
  const d = q.data;
  return (
    <Card title="Relatórios" description={`${unit.name} · o desempenho nas campanhas.`}>
      <State loading={q.isLoading} error={q.error}>
        {d ? (
          <>
            <dl className="fr-figs">
              <div>
                <dt>Alcance</dt>
                <dd>{formatInt(d.reach)}</dd>
              </div>
              <div>
                <dt>Visualizações</dt>
                <dd>{formatInt(d.views)}</dd>
              </div>
              <div>
                <dt>Engajamento</dt>
                <dd>{d.engagement_pct.toFixed(1).replace(".", ",")}%</dd>
              </div>
              <div>
                <dt>Criadores ativos</dt>
                <dd>{formatInt(d.active_creators)}</dd>
              </div>
            </dl>
            <h3 className="fr-sub">Mês a mês</h3>
            <ul className="fr-rows">
              {d.months.map((m) => (
                <li key={m.month}>
                  <div>
                    <b>{m.month}</b>
                    <small>
                      {m.campaigns} {m.campaigns === 1 ? "campanha" : "campanhas"}
                    </small>
                  </div>
                  <span>{formatInt(m.reach)} de alcance</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </State>
    </Card>
  );
}

/**
 * Franquias, visão da marca-mãe: SÓ LEITURA. Um seletor de unidade e quatro visões (campanhas, financeiro, equipe e
 * relatórios) da unidade escolhida. Não há nenhum botão de criar, editar ou excluir em unidade. Os dados vêm de um
 * adaptador único (`shared/services/franchise.ts`), hoje simulado, atrás da flag `FRANCHISE_ENABLED`.
 */
export function FranchisePage() {
  const { franchisorName } = useFranchiseAccess();
  const units = useFranchiseUnits(true);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [section, setSection] = useState<FranchiseSection>("campaigns");
  const [openId, setOpenId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const createUnit = useCreateFranchiseUnit();
  const removeUnit = useRemoveFranchiseUnit();
  const [removeOpen, setRemoveOpen] = useState(false);

  // A unidade escolhida precisa existir na lista: ao abrir escolhe a primeira, e se a atual sair da rede (removida) passa para a primeira que sobrou.
  useEffect(() => {
    if (units.data && units.data.length > 0 && !units.data.some((u) => u.id === unitId)) setUnitId(units.data[0].id);
  }, [unitId, units.data]);

  const unit = units.data?.find((u) => u.id === unitId);

  // Uma campanha aberta toma a página toda, como a campanha de um workspace comum (com a barra "← Campanhas" para voltar).
  if (unit && openId) return <FranchiseCampaignView unit={unit} campaignId={openId} onBack={() => setOpenId(null)} />;

  return (
    <PageContainer>
      <PageHeader
        title="Franquias"
        subtitle="Acompanhe as unidades da sua rede."
        actions={
          <div className="fr-head-actions">
            <Button
              variant="outline"
              disabled={!unit}
              onClick={() => {
                removeUnit.reset();
                setRemoveOpen(true);
              }}
            >
              Remover unidade
            </Button>
            <Button
              onClick={() => {
                createUnit.reset();
                setCreateOpen(true);
              }}
            >
              <Icon name="Plus" color="currentColor" size={16} />
              Criar unidade
            </Button>
          </div>
        }
      />
      {removeOpen && unit ? (
        <RemoveUnitDialog
          unit={unit}
          pending={removeUnit.isPending}
          error={removeUnit.error ? ((removeUnit.error as Error).message || "Não foi possível remover agora.") : null}
          onClose={() => setRemoveOpen(false)}
          onConfirm={() =>
            removeUnit.mutate(unit.id, {
              onSuccess: () => {
                toast.success(`${unit.name} foi removida da rede.`);
                setRemoveOpen(false);
                setOpenId(null);
                setUnitId(null);
              },
            })
          }
        />
      ) : null}
      {createOpen ? (
        <CreateUnitDialog
          pending={createUnit.isPending}
          error={createUnit.error ? ((createUnit.error as Error).message || "Não foi possível criar agora.") : null}
          onClose={() => setCreateOpen(false)}
          onSubmit={(input) =>
            createUnit.mutate(input, {
              onSuccess: (created) => {
                toast.success(`${created.name} criada. O proprietário recebeu um e-mail para entrar com acesso de Marca.`);
                setUnitId(created.id);
                setOpenId(null);
                setCreateOpen(false);
              },
            })
          }
        />
      ) : null}

      <div className="pv">
        <div className="fr-isl">
          <div className="fr-isl-id">
            <b>{franchisorName ?? "Rede"}</b>
            <small>{units.data ? `${units.data.length} unidades` : "Carregando unidades…"}</small>
          </div>
          <UnitPicker
            units={units.data}
            value={unitId}
            onChange={(id) => {
              setUnitId(id);
              setOpenId(null);
            }}
          />
          <nav className="fr-tabs" role="tablist" aria-label="Visões da unidade">
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={section === s.id} className={section === s.id ? "on" : ""} onClick={() => setSection(s.id)}>
                {s.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

        {units.error ? (
          <div className="pv"><p className="fr-note" role="alert">{errorText(units.error)}</p></div>
        ) : units.data?.length === 0 ? (
          <div className="pv">
            <p className="fr-empty">
              <b>Sua rede ainda não tem unidades</b>
              <span>Cadastre a primeira unidade: o proprietário recebe um e-mail, define a senha e entra com acesso de Marca.</span>
              <Button
                onClick={() => {
                  createUnit.reset();
                  setCreateOpen(true);
                }}
              >
                <Icon name="Plus" color="currentColor" size={16} />
                Criar primeira unidade
              </Button>
            </p>
          </div>
        ) : unit ? (
          <>
            {section === "campaigns" ? <Campaigns key={unit.id} unit={unit} onOpen={setOpenId} /> : null}
            {section === "financial" ? <Financial unit={unit} /> : null}
            {section === "team" ? <Team key={unit.id} unit={unit} /> : null}
            {section === "reports" ? <Reports unit={unit} /> : null}
          </>
        ) : null}
      <FranchiseMockSwitch />
    </PageContainer>
  );
}
