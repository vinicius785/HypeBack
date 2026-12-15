import { AdminBadge, AdminDrawer, AdminKeyValueList } from "@/components/admin/platform";
import { formatDateTime } from "@/lib/admin/format";
import { reportContentCanBeRemoved, type CommunityReport } from "@/shared/community-reports.types";

import type { ReportAction } from "./report-action-dialog";
import { ACTION_LABEL, REASON_LABEL, STATUS_LABEL, STATUS_TONE, TARGET_LABEL, TARGET_WHERE } from "./report-format";

import "@/styles/admin-community.css";

interface ReportDrawerProps {
  report: CommunityReport | null;
  canManage: boolean;
  onClose: () => void;
  onAct: (action: ReportAction) => void;
}

/**
 * O detalhe de uma denúncia. Não grava nada: a página fecha a gaveta e abre o diálogo da ação, como em Pedidos.
 *
 * Aula denunciada NÃO é apagada por aqui — é material do catálogo, feito pela plataforma, e sumiria do app
 * inteiro. Por isso o rodapé troca "Remover conteúdo" por "Resolver" quando o alvo é aula, e a gaveta explica.
 */
export function ReportDrawer({ report, canManage, onClose, onAct }: ReportDrawerProps) {
  const aberta = report?.status === "open";
  const podeRemover = report ? reportContentCanBeRemoved(report.target_type) : false;

  const items = report
    ? [
        {
          label: "Situação",
          // Na tabela "Fora do prazo" sozinho é questão de espaço; aqui o espaço existe, e "Aberta" não se perde.
          value: report.overdue ? (
            <AdminBadge tone="bad">Aberta, fora do prazo</AdminBadge>
          ) : (
            <AdminBadge tone={STATUS_TONE[report.status]}>{STATUS_LABEL[report.status]}</AdminBadge>
          ),
        },
        { label: "O que foi denunciado", value: `${TARGET_LABEL[report.target_type]} · ${TARGET_WHERE[report.target_type]}` },
        { label: "Motivo", value: REASON_LABEL[report.reason] },
        { label: "Quem denunciou", value: report.reporter ? `${report.reporter.name} (@${report.reporter.username})` : "Conta não existe mais" },
        { label: "Quem foi denunciado", value: report.reported_user ? `${report.reported_user.name} (@${report.reported_user.username})` : "Sem pessoa responsável" },
        { label: "Recebida em", value: formatDateTime(report.created_at) },
        { label: report.overdue ? "Venceu em" : "Prazo até", value: formatDateTime(report.due_at) },
        ...(report.resolved_at
          ? [{ label: report.status === "dismissed" ? "Dispensada em" : "Resolvida em", value: formatDateTime(report.resolved_at) }]
          : []),
        ...(report.action ? [{ label: "O que a equipe fez", value: ACTION_LABEL[report.action] }] : []),
      ]
    : [];

  return (
    <AdminDrawer
      open={!!report}
      onClose={onClose}
      title={report ? `${TARGET_LABEL[report.target_type]} denunciada` : "Denúncia"}
      description={report ? REASON_LABEL[report.reason] : undefined}
      size="md"
      footer={
        report && aberta && canManage ? (
          <>
            <button type="button" className="btn out" onClick={() => onAct({ report, kind: "dismiss" })}>
              Dispensar
            </button>
            <button type="button" className="btn" onClick={() => onAct({ report, kind: podeRemover ? "remove" : "resolve" })}>
              {podeRemover ? "Remover conteúdo" : "Resolver"}
            </button>
          </>
        ) : (
          <button type="button" className="btn out" onClick={onClose}>
            Fechar
          </button>
        )
      }
    >
      {report && (
        <div className="adm-rep-detail">
          <AdminKeyValueList items={items} />

          <section>
            <h4>Trecho do conteúdo</h4>
            {report.content_preview ? (
              <p className="adm-rep-preview">{report.content_preview}</p>
            ) : (
              // Dois casos diferentes, e dizer "sem trecho" nos dois esconderia qual é.
              <p className="adm-rep-none">
                {report.target_type === "lesson" || report.target_type === "lesson_comment"
                  ? "O servidor não manda trecho de aula nem de comentário de aula. Para ver, abra o conteúdo em Conteúdos."
                  : "Sem trecho: o conteúdo já pode ter sido removido."}
              </p>
            )}
          </section>

          {report.details ? (
            <section>
              <h4>O que a pessoa escreveu</h4>
              <p className="adm-rep-preview">{report.details}</p>
            </section>
          ) : null}

          {/* Dois casos, não um: quem modera precisa saber o que o botão faz; quem só acompanha precisa saber
              que a aula continua no ar, sem ler sobre um botão que não tem. */}
          {!podeRemover && aberta ? (
            <section>
              <h4>Sobre remover esta aula</h4>
              <p className="adm-rep-none">
                Aula não é apagada por aqui: ela é material do catálogo e sumiria do app inteiro.
                {canManage ? " Resolver registra que a equipe olhou." : ""} Para tirar a aula do ar, use a aba Conteúdos.
              </p>
            </section>
          ) : null}
        </div>
      )}
    </AdminDrawer>
  );
}
