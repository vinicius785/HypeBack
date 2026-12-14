import { AdminActionMenu, AdminInfoPopover } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminUser } from "@/hooks/admin/use-admin-users";
import { formatDate, formatInt } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityLesson } from "@/shared/community-content.types";

import { AUDIENCE_HELP, audienceSummary, formatDuration, instructorLabel, retentionRows } from "./content-format";

import "@/styles/admin-community.css";

function thumb(url: string | null): string | undefined {
  return url ? (url.startsWith("/") ? getUploadUrl(url) : url) : undefined;
}

/**
 * Aula como cartão: a capa em cima (duração e custo sobre ela), o título e, embaixo, as informações. As ações ficam
 * no menu "⋯" ao lado do título.
 */
export function LessonCard({ lesson, onEdit, onDelete }: { lesson: CommunityLesson; onEdit: () => void; onDelete: () => void }) {
  const cover = thumb(lesson.thumbnail_url);
  const audience = audienceSummary(lesson.audience);
  const duration = formatDuration(lesson.duration_seconds);
  const free = lesson.points_cost === 0;
  // A API devolve só o id do instrutor: o nome vem da conta (a consulta é guardada em cache e repetida pouco).
  const instructorId = lesson.instructor_id === null || lesson.instructor_id === "" ? undefined : lesson.instructor_id;
  const instructorUser = useAdminUser(instructorId);
  const instructor =
    instructorId === undefined ? instructorLabel(null) : (instructorUser.data?.name ?? (instructorUser.isLoading ? "…" : instructorLabel(instructorId)));
  return (
    <li className="adm-lesson">
      <div className="adm-lesson-cover">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <I n="video" cls="adm-lesson-ph" />}
        <span className="adm-lesson-cost" data-free={free ? "true" : undefined}>
          {free ? "Livre" : `${formatInt(lesson.points_cost)} pts`}
        </span>
        {duration ? <span className="adm-lesson-dur">{duration}</span> : null}
      </div>
      <div className="adm-lesson-body">
        <div className="adm-lesson-head">
          <div>
            <h3>{lesson.title}</h3>
            <small>{lesson.category || "Sem categoria"}</small>
          </div>
          <AdminActionMenu
            iconOnly
            variant="ghost"
            ariaLabel={`Ações de “${lesson.title}”`}
            items={[
              { id: "edit", label: "Editar", onSelect: onEdit },
              { id: "delete", label: "Excluir", tone: "danger", onSelect: onDelete },
            ]}
          />
        </div>
        <dl className="adm-lesson-meta">
          <div>
            <dt>Desbloquearam</dt>
            <dd>{formatInt(lesson.unlocks_count)}</dd>
          </div>
          <div>
            <dt>Instrutor</dt>
            <dd title={instructor}>{instructor}</dd>
          </div>
          <div>
            <dt>Criada em</dt>
            <dd>{formatDate(lesson.created_at)}</dd>
          </div>
        </dl>
        {/* Sem audiência a linha não aparece: o servidor só conta a partir do dia em que a medição começou, e
            escrever "0" antes disso diria que ninguém assistiu. */}
        {audience ? (
          <p className="adm-lesson-audience">
            <span>{audience}</span>
            {/* Só `triggerLabel`, sozinho: com ele a peça não lê `label` nem `prefix` (admin-info-popover.tsx:31),
                e é assim que os 5 usos da família nomeiam um "i" feito sob medida por item
                (admin-users-list.tsx:93, admin-user-links-tab.tsx:47, health-system.tsx:73). O carimbo com a
                data NÃO se repete aqui: fica uma vez por tela, na descrição da seção.
                A definição dos dois números vai num parágrafo só porque, do segundo em diante, o balão os
                pinta como texto de apoio (admin-kit-info-popover.css:11). */}
            <AdminInfoPopover triggerLabel={`Audiência de “${lesson.title}”`}>
              <AdminInfoPopover.Paragraph>
                {AUDIENCE_HELP.plays} {AUDIENCE_HELP.viewers}
              </AdminInfoPopover.Paragraph>
              <AdminInfoPopover.Paragraph>{AUDIENCE_HELP.notRetroactive}</AdminInfoPopover.Paragraph>
              {lesson.audience?.retention ? (
                <AdminInfoPopover.Paragraph>
                  Quanto do vídeo as pessoas assistiram:{" "}
                  {retentionRows(lesson.audience.retention)
                    .map((row) => `${row.label}: ${row.value}`)
                    .join(" · ")}
                  .
                </AdminInfoPopover.Paragraph>
              ) : null}
            </AdminInfoPopover>
          </p>
        ) : null}
      </div>
    </li>
  );
}
