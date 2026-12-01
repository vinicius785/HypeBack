import { Link } from "@tanstack/react-router";

import { AdminActionMenu } from "@/components/admin/platform/admin-action-menu";
import { Av, I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";
import type { Project } from "@/shared/services/agency-projects";

import {
  PROJECT_HEALTH_LABEL,
  PROJECT_HEALTH_TONE,
  PROJECT_STATUS_LABEL,
  PROJECT_STATUS_TONE,
  deliveryLabel,
  progressPercent,
  projectInitials,
  responsibleLine,
  taskSummary,
  taskSummaryText,
} from "./project-ui";
import { ToneBadge } from "./tone-badge";
import { buildProjectMenu, type ProjectActions } from "./use-project-actions";
import type { ProjectPermissions } from "./use-project-permissions";

/** Capa quadrada do cartão e do cabeçalho: a imagem, ou as iniciais do nome. */
export function ProjectCover({ project, size = 48 }: { project: Pick<Project, "name" | "cover_url">; size?: number }) {
  const url = getUploadUrl(project.cover_url);
  return (
    <span className="apj-cover" style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.32)) }} aria-hidden="true">
      {url ? <img src={url} alt="" /> : projectInitials(project.name) || "?"}
    </span>
  );
}

interface ProjectCardProps {
  project: Project;
  can: Pick<ProjectPermissions, "canCreate" | "canWrite" | "canDelete">;
  actions: ProjectActions;
  /** Encerrados (concluídos e arquivados) ficam com aparência mais neutra. */
  closed?: boolean;
  onOpen: () => void;
  onEdit: () => void;
}

const SCENE_BG = "linear-gradient(135deg,#ead1ff,#c47aff,#5d1390)";

/** Entrega curta para a faixa de números ("05 nov"); sem prazo, um travessão. */
function shortDelivery(deadline: string | null): string {
  if (!deadline) return "—";
  const d = new Date(`${deadline.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(/\./g, "").replace(/ de /g, " ");
}

/**
 * Cartão de projeto, no desenho do cartão de campanha: capa grande com os selos por cima (saúde e status), caixa com a
 * foto/iniciais, o nome e o responsável, uma faixa de números (progresso, tarefas, entrega) e uma legenda com o resumo
 * das tarefas. O cartão inteiro abre o projeto por um link sobreposto (sem botão dentro de botão); o menu "⋯" fica por
 * cima dele.
 */
export function ProjectCard({ project, can, actions, closed = false, onOpen, onEdit }: ProjectCardProps) {
  const { stats } = project;
  const who = responsibleLine(project);
  const percent = progressPercent(stats);
  const summary = taskSummary(stats);
  const menu = buildProjectMenu({ project, can, actions, onOpen, onEdit });
  const cover = getUploadUrl(project.cover_url);
  const status = project.status;
  const alert = project.health && project.health !== "saudavel" ? project.health : null;

  return (
    <article className="cc apj-card" data-closed={closed} role="listitem">
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        className="apj-open"
        aria-label={`Abrir projeto ${project.name} (${PROJECT_STATUS_LABEL[status]}${who ? `, responsável ${who.name}` : ""})`}
      />
      <div className="cc-img">
        <div className="cc-scene" style={{ background: SCENE_BG }}>
          {cover ? (
            <img src={cover} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <span className="apj-ini">{projectInitials(project.name) || "?"}</span>
          )}
        </div>
        <div className="cc-tags">
          <span className="badge">{alert ? PROJECT_HEALTH_LABEL[alert] : `${stats.tasks_total} ${stats.tasks_total === 1 ? "tarefa" : "tarefas"}`}</span>
          <span className={`badge ${status === "ativo" ? "on" : status === "concluido" ? "k" : ""}`}>{PROJECT_STATUS_LABEL[status]}</span>
        </div>
      </div>
      <div className="cc-box">
        <div className="cc-id">
          <span className="brand apj-brand">
            {cover ? <img src={cover} alt="" /> : projectInitials(project.name) || "?"}
          </span>
          <div className="apj-idt">
            <b title={project.name}>{project.name}</b>
            <small className="apj-who">
              {project.responsible ? (
                <>
                  <span className="apj-who-n">{who?.name}</span>
                  {who && who.extra > 0 ? (
                    <span className="apj-who-x" title={who.extraNames} aria-label={`mais ${who.extra} ${who.extra === 1 ? "participante" : "participantes"}: ${who.extraNames}`}>
                      +{who.extra}
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="apj-who-n">Sem responsável</span>
              )}
            </small>
          </div>
          <div className="apj-menu">
            <AdminActionMenu items={menu} iconOnly variant="ghost" ariaLabel={`Mais ações para ${project.name}`} />
          </div>
        </div>

        <div
          className="cc-st"
          role={percent === null ? undefined : "progressbar"}
          aria-label={percent === null ? undefined : `Progresso: ${taskSummaryText(stats)}`}
          aria-valuemin={percent === null ? undefined : 0}
          aria-valuemax={percent === null ? undefined : 100}
          aria-valuenow={percent ?? undefined}
        >
          <div>
            <small>Progresso</small>
            <b>{percent === null ? "—" : `${percent}%`}</b>
          </div>
          <div>
            <small>Tarefas</small>
            <b>{stats.tasks_total === 0 ? "0" : `${stats.tasks_done}/${stats.tasks_total}`}</b>
          </div>
          <div>
            <small>Entrega</small>
            <b>{shortDelivery(stats.deadline)}</b>
          </div>
        </div>

        <p className="apj-cap">
          <span>
            {summary.progress}
            {summary.overdue ? (
              <>
                {" · "}
                <em className="apj-late">{summary.overdue}</em>
              </>
            ) : null}
          </span>
          <span className="apj-cap-d">
            <I n="cal" cls="sm" />
            {deliveryLabel(stats)}
          </span>
        </p>
      </div>
    </article>
  );
}

/**
 * Linha da visão em lista: mesma informação do cartão (capa, nome, responsável, status e saúde, progresso das tarefas,
 * entrega) em colunas alinhadas, para comparar muitos projetos de relance. A linha inteira abre o projeto.
 */
export function ProjectRow({ project, can, actions, closed = false, onOpen, onEdit }: ProjectCardProps) {
  const { stats } = project;
  const who = responsibleLine(project);
  const percent = progressPercent(stats);
  const summary = taskSummary(stats);
  const menu = buildProjectMenu({ project, can, actions, onOpen, onEdit });

  return (
    <div className="apj-row" data-closed={closed} role="listitem">
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        className="apj-open"
        aria-label={`Abrir projeto ${project.name} (${PROJECT_STATUS_LABEL[project.status]}${who ? `, responsável ${who.name}` : ""})`}
      />
      <div className="apj-rc apj-rn">
        <ProjectCover project={project} size={40} />
        <div className="apj-id">
          <b title={project.name}>{project.name}</b>
          <small>{project.description?.trim() || taskSummaryText(stats)}</small>
        </div>
      </div>
      <div className="apj-rc apj-rw">
        {project.responsible ? (
          <>
            <Av name={project.responsible.name} src={project.responsible.avatar ?? undefined} size={24} />
            <span className="apj-who-n">{who?.name}</span>
            {who && who.extra > 0 ? (
              <span className="apj-who-x" title={who.extraNames} aria-label={`mais ${who.extra} ${who.extra === 1 ? "participante" : "participantes"}: ${who.extraNames}`}>
                +{who.extra}
              </span>
            ) : null}
          </>
        ) : (
          <span className="apj-who-n">Sem responsável</span>
        )}
      </div>
      <div className="apj-rc apj-rb">
        <ToneBadge tone={PROJECT_STATUS_TONE[project.status]}>{PROJECT_STATUS_LABEL[project.status]}</ToneBadge>
        {project.health && project.health !== "saudavel" ? (
          <ToneBadge tone={PROJECT_HEALTH_TONE[project.health]}>{PROJECT_HEALTH_LABEL[project.health]}</ToneBadge>
        ) : null}
      </div>
      <div className="apj-rc apj-rp">
        <div
          className="apj-bar"
          role={percent === null ? undefined : "progressbar"}
          aria-hidden={percent === null ? true : undefined}
          aria-label={percent === null ? undefined : `Progresso: ${taskSummaryText(stats)}`}
          aria-valuemin={percent === null ? undefined : 0}
          aria-valuemax={percent === null ? undefined : 100}
          aria-valuenow={percent ?? undefined}
        >
          <i style={{ width: `${percent ?? 0}%` }} />
        </div>
        <span className="apj-rt">
          {summary.progress}
          {summary.overdue ? (
            <>
              {" · "}
              <em className="apj-late">{summary.overdue}</em>
            </>
          ) : null}
        </span>
        <span className="apj-rt apj-rdm">{deliveryLabel(stats)}</span>
      </div>
      <div className="apj-rc apj-rd">{deliveryLabel(stats)}</div>
      <div className="apj-menu apj-rm">
        <AdminActionMenu items={menu} iconOnly variant="ghost" ariaLabel={`Mais ações para ${project.name}`} />
      </div>
    </div>
  );
}

/** Cabeçalho das colunas da visão em lista (decorativo: cada linha já se descreve sozinha). */
export function ProjectListHead() {
  return (
    <div className="apj-lh" aria-hidden="true">
      <span>Projeto</span>
      <span>Responsável</span>
      <span>Status</span>
      <span>Tarefas</span>
      <span>Entrega</span>
      <span />
    </div>
  );
}

/** Esqueleto com a mesma estrutura do cartão. */
export function ProjectCardSkeleton() {
  return (
    <div className="cc apj-card" aria-hidden="true">
      <div className="cc-img">
        <span className="apj-sk" style={{ position: "absolute", inset: 0, display: "block", borderRadius: 0 }} />
      </div>
      <div className="cc-box">
        <div className="cc-id">
          <span className="apj-sk" style={{ width: 46, height: 46, borderRadius: "50%" }} />
          <div className="apj-idt">
            <span className="apj-sk" style={{ width: "62%", height: 16, display: "block" }} />
            <span className="apj-sk" style={{ width: "40%", height: 12, display: "block", marginTop: 8 }} />
          </div>
        </div>
        <span className="apj-sk" style={{ height: 62, display: "block", borderRadius: 20 }} />
      </div>
    </div>
  );
}
