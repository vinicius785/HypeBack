import { useEffect, useRef } from "react";

import {
  AdminAvatar,
  AdminBadge,
  AdminErrorState,
  AdminNotFound,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminSkeleton,
  AdminSkeletonLines,
  AdminStatusBadge,
  AdminTabPanel,
  AdminTabs,
  type AdminCrumb,
  type AdminTabItem,
} from "@/components/admin/platform";
import { useAuth } from "@/contexts/auth-context";
import { useAdminSearchParam } from "@/hooks/admin/use-admin-search-param";
import { useAdminUser } from "@/hooks/admin/use-admin-users";
import { AdminApiError, isAdminApiError } from "@/lib/admin/admin-client";
import type { AdminUserDetail } from "@/shared/admin-platform.types";

import { AdminUserActionNotice, AdminUserActions } from "./admin-user-actions";
import { AdminUserActivityTab } from "./admin-user-activity-tab";
import { PlanCard } from "@/components/admin/plans/plan-card";
import { AdminUserData, AdminUserSituation, AdminUserSuspension } from "./admin-user-info";
import { AccountSituationBadge } from "./account-situation";
import { AdminUserNetworks } from "./admin-user-networks";
import { AdminUserTrustSection } from "./admin-user-trust";
import { AdminUserLinksTab } from "./admin-user-links-tab";
import { PERSONA_BADGE, PERSONA_BADGE_TITLE, PLATFORM_ADMIN_BADGE_TITLE } from "@/lib/admin/labels";
import { AdminUserSessionsTab } from "./admin-user-sessions-tab";
import { userKindText } from "./admin-users-format";
import { usersListLabel, usersListLink } from "./admin-users-links";

import "@/styles/admin-users.css";

/**
 * Três abas: `summary` (Resumo, a padrão), `account` (Conta) e `activity`.
 *
 * `links` e `sessions` continuam aceitas e caem em `account`: eram abas de verdade, e a tela de alertas de
 * segurança liga para `?tab=sessions`. Um link guardado por alguém não pode parar de funcionar porque as abas
 * se juntaram — chegando por ele, a ficha ainda rola até as sessões.
 */
export const ADMIN_USER_TABS = ["summary", "account", "activity", "links", "sessions"] as const;
export type AdminUserTab = (typeof ADMIN_USER_TABS)[number];

/** `validateSearch` da rota do detalhe: só `tab`, e só um valor conhecido (a barra de endereço é entrada de usuário). */
export function validateAdminUserSearch(raw: Record<string, unknown>): { tab?: AdminUserTab } {
  const tab = (ADMIN_USER_TABS as readonly unknown[]).includes(raw.tab) ? (raw.tab as AdminUserTab) : undefined;
  return tab && tab !== "summary" ? { tab } : {};
}

/** Migalha de volta à lista: calculada a cada render, para levar os filtros e a ordenação que a pessoa deixou. */
const listCrumb = (kind?: string): AdminCrumb => ({ label: usersListLabel(kind), to: usersListLink(kind) });

/** O id da URL precisa ser um inteiro positivo; qualquer outra coisa nem vai ao servidor. */
const VALID_USER_ID = /^[1-9]\d{0,17}$/;

function DetailSkeleton() {
  return (
    <AdminPage>
      <AdminPageHeader
        breadcrumb={[listCrumb(), { label: "Usuário" }]}
        leading={<AdminSkeleton width={64} height={64} radius="50%" />}
        title={
          <>
            <AdminSkeleton width={240} height={34} />
            <span className="adm-sr">Usuário</span>
          </>
        }
        subtitle={<AdminSkeleton width={200} height={14} />}
      />
      <span className="adm-sr" role="status">
        Carregando usuário…
      </span>
      <AdminSection>
        <AdminSkeletonLines lines={5} />
      </AdminSection>
    </AdminPage>
  );
}

function DetailError({ error, onRetry, retrying }: { error: unknown; onRetry?: () => void; retrying?: boolean }) {
  return (
    <AdminPage>
      <AdminPageHeader breadcrumb={[listCrumb(), { label: "Usuário" }]} title="Usuário" />
      {isAdminApiError(error, "NOT_FOUND") ? (
        <AdminNotFound entity="usuário" backTo={usersListLink()} />
      ) : (
        <AdminErrorState boxed error={error} onRetry={onRetry} retrying={retrying} />
      )}
    </AdminPage>
  );
}

function AdminUserDetailView({ user }: { user: AdminUserDetail }) {
  const { user: me } = useAuth();
  const [tab, setTab] = useAdminSearchParam<AdminUserTab>("tab", "summary", ADMIN_USER_TABS);

  /* O Resumo do criador abre por quem ele é (redes, alcance, plano). Marca, agência e administrador não têm rede
     nenhuma para abrir, então nessas fichas o cadastro segue sendo o que o Resumo mostra. */
  const isCreator = user.kind === "creator";
  // as duas antigas caem na aba "Conta"
  const activeTab: AdminUserTab = tab === "links" || tab === "sessions" ? "account" : tab;

  /* Quem chega por `?tab=sessions` (o botão do alerta de segurança) quer as sessões, não o topo da aba: antes
     elas eram a aba inteira. Rola até elas uma vez, na chegada — nunca quando a pessoa troca de aba na mão. */
  const sessionsRef = useRef<HTMLDivElement>(null);
  const chegouPelasSessoes = useRef(tab === "sessions");
  useEffect(() => {
    if (!chegouPelasSessoes.current) return;
    chegouPelasSessoes.current = false;
    // o jsdom dos testes não implementa `scrollIntoView`; rolar é melhoria, nunca motivo de a tela quebrar
    sessionsRef.current?.scrollIntoView?.({ block: "start" });
  }, []);

  const tabs: AdminTabItem<AdminUserTab>[] = [
    { id: "summary", label: "Resumo" },
    { id: "account", label: "Conta" },
    { id: "activity", label: "Atividade" },
  ];

  return (
    <AdminPage>
      <AdminPageHeader
        breadcrumb={[listCrumb(user.kind), { label: user.name }]}
        leading={<AdminAvatar name={user.name} photo={user.photo} size={64} />}
        title={user.name}
        // O nome fica sozinho na linha do título; o e-mail e as etiquetas (estado, tipo, admin) vêm juntos logo abaixo.
        subtitle={
          <span className="adm-users-id">
            <span className="adm-users-id-email">{user.email}</span>
            <span className="adm-users-id-badges">
              {user.kind === "creator" && user.account_status ? (
                <AccountSituationBadge value={user.account_status} />
              ) : (
                <AdminStatusBadge kind="user" value={user.status} title={user.pending_step?.label} />
              )}
              {/* conta em cadastro: o texto que a API já manda sobre a etapa em que ela parou fica à vista, ao lado */}
              {user.status === "pending" && user.pending_step?.label ? <span className="adm-muted">{user.pending_step.label}</span> : null}
              <AdminBadge>{userKindText(user.kind)}</AdminBadge>
              {/* A mesma etiqueta da lista. Se aparecesse lá e sumisse aqui, quem abrisse a ficha
                  para conferir acharia que se enganou. */}
              {user.is_persona ? (
                <AdminBadge tone="brand" title={PERSONA_BADGE_TITLE}>
                  {PERSONA_BADGE}
                </AdminBadge>
              ) : null}
              {user.is_platform_admin ? (
                <AdminBadge tone="brand" title={PLATFORM_ADMIN_BADGE_TITLE}>
                  Admin da plataforma
                </AdminBadge>
              ) : null}
            </span>
          </span>
        }
        actions={<AdminUserActions user={user} selfId={me?.id} />}
      />

      <AdminUserActionNotice user={user} selfId={me?.id} />
      <AdminUserSituation user={user} />
      <AdminUserSuspension user={user} />

      <AdminTabs tabs={tabs} value={activeTab} onChange={setTab} ariaLabel="Seções do usuário" idPrefix="admin-user" />
      <AdminTabPanel idPrefix="admin-user" id="summary" active={activeTab === "summary"}>
        {/* A ficha de um criador abre por quem ele é — as redes e o alcance, na linha inteira — e só depois pelo
            que decidimos sobre a conta (plano e confiança). O que o sistema guarda do cadastro mudou de aba. */}
        <div className="adm-users-summary">
          {isCreator ? (
            <>
              <AdminUserNetworks user={user} className="adm-users-presence" />
              <PlanCard type="user" id={String(user.id)} name={user.name} detailed />
            </>
          ) : (
            <AdminUserData user={user} />
          )}
          <AdminUserTrustSection trust={user.trust} />
        </div>
      </AdminTabPanel>
      {/* Uma aba só para o que o sistema guarda da conta: o cadastro (quando saiu do Resumo), os workspaces e os
          logins que ainda valem. Eram três abas de um bloco cada — juntas cabem numa tela e poupam dois cliques. */}
      <AdminTabPanel idPrefix="admin-user" id="account" active={activeTab === "account"} className="adm-users-stack">
        {isCreator ? <AdminUserData user={user} /> : null}
        <AdminUserLinksTab user={user} />
        <div ref={sessionsRef}>
          <AdminUserSessionsTab user={user} />
        </div>
      </AdminTabPanel>
      <AdminTabPanel idPrefix="admin-user" id="activity" active={activeTab === "activity"}>
        <AdminUserActivityTab userId={user.id} />
      </AdminTabPanel>
    </AdminPage>
  );
}

/**
 * Detalhe do usuário (`/admin/users/:userId`): cabeçalho com foto, nome, e-mail, estado, tipo e as ações; o aviso de
 * por que não há ação (quando é o caso) e o bloco da suspensão (quando há); e as abas Resumo, Conta e Atividade
 * (na URL: `?tab=`).
 */
export function AdminUserDetailScreen({ userId }: { userId: string }) {
  const validId = VALID_USER_ID.test(userId);
  const query = useAdminUser(validId ? userId : undefined);

  if (!validId) {
    return <DetailError error={new AdminApiError({ status: 404, code: "NOT_FOUND", message: "Usuário não encontrado." })} />;
  }
  if (query.isLoading) return <DetailSkeleton />;
  if (!query.data) {
    return <DetailError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />;
  }
  // `key`: ir de um usuário a outro (pelo link de quem agiu) começa do zero: aba, página e diálogo não "vazam".
  return <AdminUserDetailView key={query.data.id} user={query.data} />;
}
