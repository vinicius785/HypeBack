import { useMemo, useState } from "react";

import {
  AdminActionMenu,
  AdminBadge,
  AdminConfirmDialog,
  AdminPage,
  AdminPageHeader,
  AdminTable,
  adminErrorMessage,
  adminToast,
  type AdminBadgeTone,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useChallengeMutations, useChallenges } from "@/hooks/admin/use-admin-challenges";
import { formatInt } from "@/lib/admin/format";
import { CHALLENGE_REDEEM_DAYS, CHALLENGE_REWARD_CAP, type Challenge, type ChallengeStatus } from "@/shared/hype-points.types";
import { challengeStatus } from "@/shared/services/admin-challenges";

import { ChallengeDialog } from "./challenge-dialog";
import { dateOnly } from "./challenge-utils";

import "@/styles/admin-hype-points.css";

const STATUS_LABEL: Record<ChallengeStatus, string> = {
  scheduled: "Agendado",
  live: "No ar",
  redeem: "Em resgate",
  ended: "Encerrado",
  inactive: "Desativado",
};
const STATUS_TONE: Record<ChallengeStatus, AdminBadgeTone> = {
  scheduled: "brand",
  live: "ok",
  redeem: "brand",
  ended: "muted",
  inactive: "muted",
};

/**
 * Desafios (`/admin/desafios`): metas mensais que pagam Hype Points ao criador. O prêmio tem teto por período e o
 * resgate vale por 3 dias depois do fim. A API ainda não tem as rotas: a lista usa dados de exemplo.
 */
export function AdminChallengesPage() {
  const query = useChallenges();
  const { remove } = useChallengeMutations();
  const [form, setForm] = useState<{ challenge?: Challenge } | null>(null);
  const [deleting, setDeleting] = useState<Challenge | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>();
  const rows = useMemo(() => query.data, [query.data]);

  const columns: AdminTableColumn<Challenge>[] = [
    {
      key: "title",
      header: "Desafio",
      width: "minmax(220px, 2.4fr)",
      primary: true,
      cell: (c) => (
        <span className="adm-hp-cell">
          <b>{c.title}</b>
          <small>{c.description}</small>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "120px",
      cell: (c) => {
        const status = challengeStatus(c);
        return <AdminBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</AdminBadge>;
      },
    },
    { key: "goal", header: "Meta", width: "130px", hideBelow: "sm", cell: (c) => `${formatInt(c.target)} ${c.unit}` },
    { key: "reward", header: "Prêmio", width: "110px", align: "right", cell: (c) => `${formatInt(c.reward_points)} HP` },
    {
      key: "period",
      header: "Período",
      width: "minmax(170px, 1.4fr)",
      hideBelow: "md",
      cell: (c) => (
        <span className="adm-hp-cell">
          {dateOnly(c.starts_at)}
          <small>até {dateOnly(c.ends_at)}</small>
        </span>
      ),
    },
  ];

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      await remove.mutateAsync(deleting.id);
      adminToast.success("Desafio excluído.");
      setDeleting(null);
    } catch (failure) {
      setDeleteError(adminErrorMessage(failure, "Não foi possível excluir o desafio."));
    }
  };

  return (
    <AdminPage>
      <AdminPageHeader
        title="Desafios"
        subtitle={`Metas mensais que pagam Hype Points ao criador. O prêmio vai até ${CHALLENGE_REWARD_CAP} pontos por período e o resgate vale por ${CHALLENGE_REDEEM_DAYS} dias depois do fim. Ainda sem ligação com a API: a lista vem de lá, e nada feito aqui fica salvo.`}
        actions={
          <button type="button" className="btn" onClick={() => setForm({})}>
            <I n="plus" cls="sm" />
            Novo desafio
          </button>
        }
      />

      <AdminTable
        caption="Desafios"
        columns={columns}
        rows={rows}
        rowKey={(c) => c.id}
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
        empty={{ title: "Nenhum desafio ainda", description: "Os desafios vêm da API, que ainda não tem essas rotas. Enquanto isso a lista fica vazia." }}
        rowActions={(c) => (
          <AdminActionMenu
            iconOnly
            variant="ghost"
            ariaLabel={`Ações de “${c.title}”`}
            items={[
              { id: "edit", label: "Editar", onSelect: () => setForm({ challenge: c }) },
              { id: "delete", label: "Excluir", tone: "danger", onSelect: () => (setDeleteError(undefined), setDeleting(c)) },
            ]}
          />
        )}
      />

      {form ? <ChallengeDialog challenge={form.challenge} onClose={() => setForm(null)} /> : null}

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Desafio · ${deleting.title}` : undefined}
        title="Excluir este desafio?"
        description="Ele some do app na hora. Não dá para desfazer."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir desafio"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </AdminPage>
  );
}
