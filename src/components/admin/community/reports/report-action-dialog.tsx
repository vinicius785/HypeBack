import { useState } from "react";

import { AdminConfirmDialog, adminErrorMessage, adminToast } from "@/components/admin/platform";
import { useReportActions } from "@/hooks/admin/use-admin-community-reports";
import type { CommunityReport } from "@/shared/community-reports.types";

import { TARGET_LABEL } from "./report-format";

/** As três ações da fila. `remove` não existe para aula — quem decide isso é a página. */
export type ReportAction = { report: CommunityReport; kind: "remove" | "resolve" | "dismiss" };

/**
 * Montado pela página só enquanto há ação em curso, como a fila de Pedidos faz. É isso que garante o que o
 * `AdminConfirmDialog` promete — "o texto reinicia a cada abertura" —, e é por isso que o erro mora aqui: num
 * componente que sempre existe, o erro de uma denúncia reapareceria na próxima.
 *
 * O contrato não tem campo de motivo em nenhuma das duas rotas, então `reason={false}` nas três. Se a auditoria
 * precisar do motivo, é mudança de contrato, não de tela.
 */
export function ReportActionDialog({ action, onDone }: { action: ReportAction; onDone: () => void }) {
  const { resolve, removeContent } = useReportActions();
  const [erro, setErro] = useState<string | null>(null);
  const { report, kind } = action;

  const executar = async () => {
    setErro(null);
    try {
      if (kind === "remove") {
        await removeContent.mutateAsync(report.id);
        adminToast.success("Conteúdo removido e denúncia resolvida.");
      } else if (kind === "resolve") {
        await resolve.mutateAsync({ id: report.id, status: "actioned" });
        adminToast.success("Denúncia resolvida.");
      } else {
        await resolve.mutateAsync({ id: report.id, status: "dismissed", action: "no_violation" });
        adminToast.success("Denúncia dispensada.");
      }
      onDone();
    } catch (failure) {
      // Uma falha por ação, na palavra do botão que a pessoa apertou: quem dispensou não lê "resolver".
      setErro(adminErrorMessage(failure, texto.erro));
    }
  };

  const texto = {
    remove: {
      title: "Remover o conteúdo denunciado?",
      description: "O conteúdo sai do app e todas as denúncias sobre ele são resolvidas. Não dá para desfazer.",
      consequences: undefined,
      confirmLabel: "Remover conteúdo",
      pendingLabel: "Removendo…",
      erro: "Não foi possível remover o conteúdo.",
    },
    // `resolve` só é alcançável quando o alvo NÃO pode ser removido — hoje, só aula. Como a página fecha a
    // gaveta antes de abrir o diálogo, a explicação que estava lá precisa estar aqui: é aqui que se decide.
    resolve: {
      title: "Resolver esta denúncia?",
      description: "Fica registrado que a equipe olhou a denúncia e ela sai da fila das abertas.",
      consequences: [
        "A aula continua no app: é material do catálogo e não é apagada por aqui.",
        "Para tirar a aula do ar, use a aba Conteúdos.",
      ],
      confirmLabel: "Resolver",
      pendingLabel: "Resolvendo…",
      erro: "Não foi possível resolver a denúncia.",
    },
    dismiss: {
      title: "Dispensar esta denúncia?",
      description: "Fica registrado que a equipe olhou e não viu infração. O conteúdo continua no app.",
      consequences: undefined,
      confirmLabel: "Dispensar",
      pendingLabel: "Dispensando…",
      erro: "Não foi possível dispensar a denúncia.",
    },
  }[kind];

  return (
    <AdminConfirmDialog
      open
      tone={kind === "remove" ? "danger" : "neutral"}
      eyebrow={TARGET_LABEL[report.target_type]}
      title={texto.title}
      description={texto.description}
      consequences={texto.consequences}
      confirmLabel={texto.confirmLabel}
      cancelLabel="Voltar"
      pending={resolve.isPending || removeContent.isPending}
      pendingLabel={texto.pendingLabel}
      error={erro}
      reason={false}
      onConfirm={() => void executar()}
      onClose={onDone}
    />
  );
}
