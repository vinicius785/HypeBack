import { useState } from "react";

import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminSection,
  AdminSkeleton,
  adminErrorMessage,
  adminToast,
} from "@/components/admin/platform";
import { useCommunityLessons, useLessonMutations } from "@/hooks/admin/use-admin-community-content";
import { formatInt } from "@/lib/admin/format";
import type { CommunityLesson } from "@/shared/community-content.types";

import { measuringSinceText } from "./content-format";
import { LessonCard } from "./lesson-card";
import { LessonDialog } from "./lesson-dialog";

import "@/styles/admin-community.css";

/**
 * O aviso de excluir, em três casos. `unlocks_count` só vem em aula PAGA: em aula livre o campo é ausente, e
 * ausente quer dizer "não se aplica", não "zero". Por isso quem decide se houve cobrança é `points_cost`, que
 * vem sempre — falar em "pontos já cobrados" numa aula livre seria mentira.
 */
function deleteWarning(lesson: CommunityLesson | null): string {
  if (!lesson) return "";
  if (lesson.points_cost === 0) return "A aula some do app. Ela é livre, então ninguém gastou pontos nela. Não dá para desfazer.";
  const unlocks = lesson.unlocks_count;
  if (typeof unlocks !== "number" || unlocks === 0) {
    return "A aula some do app. Ninguém a desbloqueou ainda, então não há pontos a devolver. Não dá para desfazer.";
  }
  return `A aula some do app. ${formatInt(unlocks)} ${unlocks === 1 ? "pessoa já desbloqueou" : "pessoas já desbloquearam"} e os pontos cobrados NÃO são devolvidos. Não dá para desfazer.`;
}

/** Aba Aulas: o que está na aba Conteúdos do app, com custo, quantos desbloquearam e o instrutor. */
export function CommunityLessons() {
  const query = useCommunityLessons();
  const { remove } = useLessonMutations();
  const lessons = query.data?.data ?? [];
  const measuring = measuringSinceText(query.data?.meta);
  const [editing, setEditing] = useState<CommunityLesson | "new" | null>(null);
  const [deleting, setDeleting] = useState<CommunityLesson | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>();

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      await remove.mutateAsync(deleting.id);
      adminToast.success("Aula excluída.");
      setDeleting(null);
    } catch (failure) {
      setDeleteError(adminErrorMessage(failure, "Não foi possível excluir a aula."));
    }
  };

  return (
    <>
      <AdminSection
        title="Aulas"
        description={
          // O carimbo só entra quando o servidor manda a data: nada é retroativo, e sem ele a tela não tem o que
          // prometer sobre o período medido.
          measuring
            ? `Vídeos da aba Conteúdos do app. Custo 0 deixa a aula livre. ${measuring}.`
            : "Vídeos da aba Conteúdos do app. Custo 0 deixa a aula livre."
        }
        actions={
          <button type="button" className="btn adm-btn-sm" onClick={() => setEditing("new")}>
            Nova aula
          </button>
        }
      >
        {query.isLoading ? (
          <div className="adm-lesson-grid" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <AdminSkeleton key={i} height={250} />
            ))}
          </div>
        ) : query.error ? (
          <AdminErrorState error={query.error} onRetry={() => void query.refetch()} retrying={query.isRefetching} compact />
        ) : lessons.length === 0 ? (
          <AdminEmptyState
            compact
            title="Nenhuma aula cadastrada"
            description="O app esconde a fileira de aulas até haver conteúdo. Use “Nova aula” para começar."
          />
        ) : (
          <ul className="adm-lesson-grid" aria-label="Aulas">
            {lessons.map((lesson) => (
              <LessonCard
                key={lesson.id}
                lesson={lesson}
                onEdit={() => setEditing(lesson)}
                onDelete={() => (setDeleteError(undefined), setDeleting(lesson))}
              />
            ))}
          </ul>
        )}
      </AdminSection>

      {editing ? <LessonDialog lesson={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Aula · ${deleting.title}` : undefined}
        title="Excluir esta aula?"
        description={deleteWarning(deleting)}
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir aula"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
