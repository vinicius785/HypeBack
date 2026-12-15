import { useEffect, useRef } from "react";

import { AdminActionMenu } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { formatInt } from "@/lib/admin/format";
import { getUploadUrl } from "@/lib/utils/api";
import type { CommunityPlaylist } from "@/shared/community-content.types";

import "@/styles/admin-community.css";

function cover(url: string | null): string | undefined {
  return url ? (url.startsWith("/") ? getUploadUrl(url) : url) : undefined;
}

/** "Nenhuma aula" é diferente de "0 aulas": o número aqui vem sempre do servidor, e zero é uma playlist vazia de verdade. */
function lessonsLabel(count: number): string {
  if (count === 0) return "Nenhuma aula";
  return `${formatInt(count)} ${count === 1 ? "aula" : "aulas"}`;
}

/**
 * Playlist como cartão, no mesmo desenho das aulas (`adm-lesson*`): o cartão de conteúdo desta área já existe, e
 * uma cópia das regras só criaria dois lugares para mudar. O que é da playlist ganha classe própria: o selo de
 * arquivada e a fileira de ordem.
 */
export function PlaylistCard({
  playlist,
  index,
  total,
  busy,
  onLessons,
  onEdit,
  onArchive,
  onDelete,
  onMove,
}: {
  playlist: CommunityPlaylist;
  index: number;
  total: number;
  busy: boolean;
  onLessons: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onMove: (to: number) => void;
}) {
  const image = cover(playlist.cover_url);
  const back = useRef<HTMLButtonElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  const pressed = useRef<"back" | "forward" | null>(null);

  // Quem move com o teclado perde o foco ao chegar na ponta: o botão que acabou de ser apertado vira
  // `disabled`, e o foco cai no corpo da página. Levamos o foco para o irmão, que continua valendo.
  useEffect(() => {
    if (!pressed.current) return;
    const apertado = pressed.current === "back" ? back.current : forward.current;
    const irmao = pressed.current === "back" ? forward.current : back.current;
    (apertado?.disabled ? irmao : apertado)?.focus();
    pressed.current = null;
  }, [index]);

  return (
    <li className="adm-lesson">
      <div className="adm-lesson-cover">
        {image ? <img src={image} alt="" loading="lazy" /> : <I n="list" cls="adm-lesson-ph" />}
        {/* Arquivada continua na tela: quem arquivou precisa achar para voltar atrás. */}
        {playlist.active ? null : <span className="adm-plist-off">Arquivada</span>}
      </div>
      <div className="adm-lesson-body">
        <div className="adm-lesson-head">
          <div>
            <h3>{playlist.title}</h3>
            <small>
              <button type="button" className="adm-textbtn adm-plist-count" onClick={onLessons}>
                {lessonsLabel(playlist.lessons_count)}
              </button>
            </small>
          </div>
          <AdminActionMenu
            iconOnly
            variant="ghost"
            ariaLabel={`Ações de “${playlist.title}”`}
            items={[
              { id: "lessons", label: "Ver aulas", onSelect: onLessons },
              { id: "edit", label: "Editar", onSelect: onEdit },
              playlist.active
                ? { id: "archive", label: "Arquivar", onSelect: onArchive }
                : { id: "unarchive", label: "Reativar", onSelect: onArchive },
              { id: "delete", label: "Excluir", tone: "danger" as const, onSelect: onDelete },
            ]}
          />
        </div>
        <div className="adm-plist-ord">
          <button
            type="button"
            ref={back}
            className="adm-iconbtn"
            aria-label={`Mover “${playlist.title}” para trás`}
            disabled={busy || index === 0}
            onClick={() => ((pressed.current = "back"), onMove(index - 1))}
          >
            <I n="chevl" cls="sm" />
          </button>
          <button
            type="button"
            ref={forward}
            className="adm-iconbtn"
            aria-label={`Mover “${playlist.title}” para frente`}
            disabled={busy || index === total - 1}
            onClick={() => ((pressed.current = "forward"), onMove(index + 1))}
          >
            <I n="chev" cls="sm" />
          </button>
          <span>
            {index + 1} de {total}
          </span>
        </div>
      </div>
    </li>
  );
}
