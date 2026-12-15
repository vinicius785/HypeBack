import { useState } from "react";

import {
  AdminBadge,
  AdminEntityCell,
  AdminFilterBar,
  AdminPage,
  AdminPageHeader,
  AdminPager,
  AdminRefreshButton,
  AdminSection,
  AdminTable,
  type AdminFilterDef,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminCapabilities } from "@/hooks/admin/use-admin-team";
import { formatDate, formatDateTime } from "@/lib/admin/format";
import { type CommunityReport, type ReportStatus } from "@/shared/community-reports.types";
import { useCommunityReports } from "@/hooks/admin/use-admin-community-reports";

import { ReportActionDialog, type ReportAction } from "./report-action-dialog";
import { ReportDrawer } from "./report-drawer";
import { REASON_LABEL, STATUS_LABEL, STATUS_OPTIONS, STATUS_TONE, TARGET_LABEL } from "./report-format";

const PER_PAGE = 20;

/**
 * Denúncias (`/admin/denuncias`): o que a comunidade denunciou, de qualquer canto — publicação, comentário, live,
 * mensagem, aula e comentário de aula.
 *
 * A ordem é do servidor: abertas primeiro, a que vence antes no topo. O prazo é de 24 horas, e `overdue` vem
 * pronto de lá — não se recalcula aqui, porque o relógio que vale é o do servidor.
 */
export function AdminReportsPage() {
  const capabilities = useAdminCapabilities();
  // Remover conteúdo do app é a ação mais pesada do Backoffice, e não há chave de permissão para moderação da
  // Comunidade — a lista é fechada ('read', 'users.moderate', 'workspaces.moderate', 'support.manage'). Então
  // `isAdmin` sozinho, como a fila de Pedidos faz pelo mesmo motivo. Isto só decide o que aparece: a API confere
  // o papel em cada escrita.
  const canManage = capabilities.isAdmin;

  const [status, setStatus] = useState<ReportStatus | "all">("open");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [action, setAction] = useState<ReportAction | null>(null);

  const list = useCommunityReports({ status, page, per_page: PER_PAGE });
  const meta = list.data?.meta;

  const filters: AdminFilterDef[] = [
    { kind: "select", key: "status", label: "Situação", options: STATUS_OPTIONS, defaultValue: "open", inline: true },
  ];

  const columns: AdminTableColumn<CommunityReport>[] = [
    {
      key: "target",
      header: "Denúncia",
      width: "minmax(0, 1.6fr)",
      primary: true,
      cell: (report) => (
        <span className="adm-rep-cell">
          <b>
            {TARGET_LABEL[report.target_type]} · {REASON_LABEL[report.reason]}
          </b>
          {/* Aula e comentário de aula não têm prévia no servidor, e conteúdo removido também não.
              A tela diz qual é o caso em vez de deixar a célula muda. */}
          <small>{report.content_preview ?? "Sem trecho para mostrar"}</small>
        </span>
      ),
    },
    {
      key: "reported",
      header: "Denunciado",
      width: "minmax(0, 1.4fr)",
      hideBelow: "sm",
      cell: (report) =>
        report.reported_user ? (
          <AdminEntityCell name={report.reported_user.name} subtitle={`@${report.reported_user.username}`} size={36} />
        ) : (
          // Aula da plataforma não tem dono-pessoa, e conta apagada some: as duas chegam aqui como nulo.
          <span className="adm-rep-none">Sem pessoa responsável</span>
        ),
    },
    {
      key: "status",
      header: "Situação",
      width: "140px",
      cell: (report) =>
        report.overdue ? (
          <AdminBadge tone="bad">Fora do prazo</AdminBadge>
        ) : (
          <AdminBadge tone={STATUS_TONE[report.status]}>{STATUS_LABEL[report.status]}</AdminBadge>
        ),
    },
    {
      key: "created",
      header: "Recebida",
      width: "120px",
      nowrap: true,
      hideBelow: "md",
      cell: (report) => <span title={formatDateTime(report.created_at)}>{formatDate(report.created_at)}</span>,
    },
    {
      key: "actions",
      header: "",
      headerLabel: "Ações",
      mobileLabel: "",
      width: "110px",
      cell: (report) => (
        <button type="button" className="btn out adm-btn-sm" onClick={() => setOpenId(report.id)}>
          Detalhes
        </button>
      ),
    },
  ];

  return (
    <AdminPage>
      <AdminPageHeader
        title="Denúncias"
        subtitle="O que a comunidade denunciou. O prazo para responder é de 24 horas, e a fila já chega na ordem de urgência: abertas primeiro, a que vence antes no topo."
      />

      {/* Quem não modera vê a fila sem ação nenhuma. O porquê vem numa linha discreta, como em Pedidos: o
          resumo da página continua contando o que a fila é, e o aviso fala com a pessoa, não com a regra. */}
      {!canManage && (
        <p className="adm-rep-note">
          <I n="lock" cls="sm" />
          <span>O seu papel na equipe só permite acompanhar a fila: quem resolve denúncias e remove conteúdo é o administrador da plataforma.</span>
        </p>
      )}

      <AdminFilterBar
        filters={filters}
        values={{ status }}
        onChange={(patch) => {
          if (patch.status !== undefined) setStatus(patch.status as ReportStatus | "all");
          setPage(1);
        }}
        onClear={() => {
          setStatus("open");
          setPage(1);
        }}
        compact
        trailing={<AdminRefreshButton iconOnly onClick={() => void list.refetch()} loading={list.isFetching} />}
      />

      <AdminSection flush>
        <AdminTable
          caption="Denúncias da comunidade"
          columns={columns}
          rows={list.data?.data}
          rowKey={(report) => report.id}
          loading={list.isLoading}
          refreshing={list.isFetching && !list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
          empty={
            status === "open"
              ? { title: "Nenhuma denúncia aberta", description: "Nada esperando resposta agora. Troque a situação para ver as resolvidas e as dispensadas." }
              : { title: "Nenhuma denúncia nesta situação", description: "Troque o filtro para ver as outras." }
          }
          footer={meta ? <AdminPager page={meta.page} perPage={meta.per_page} total={meta.total} onPageChange={setPage} disabled={list.isFetching} /> : undefined}
        />
      </AdminSection>

      <ReportDrawer
        report={list.data?.data.find((report) => report.id === openId) ?? null}
        canManage={canManage}
        onClose={() => setOpenId(null)}
        onAct={(next) => {
          // Fecha a gaveta antes de abrir o diálogo, como Pedidos: duas camadas abertas disputam o foco.
          setOpenId(null);
          setAction(next);
        }}
      />

      {action && <ReportActionDialog action={action} onDone={() => setAction(null)} />}
    </AdminPage>
  );
}
