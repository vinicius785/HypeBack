import { I } from "@/components/prototype/ui";
import { formatInt } from "@/lib/admin/format";
import { metricOf, type ChallengeBody } from "@/shared/hype-points.types";

/** Prévia do cartão do desafio como o criador vê no app (progresso zerado). */
export function ChallengePreview({ draft }: { draft: ChallengeBody }) {
  const metric = metricOf(draft.metric);
  const target = draft.target >= 1 ? draft.target : 1;
  return (
    <div className="adm-phone">
      <span className="adm-phone-ghost" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <div className="adm-hp-card">
        {draft.active ? null : <em className="adm-hp-off">Desativado</em>}
        <span className="adm-hp-card-ic">
          <I n={draft.icon || "trophy"} />
        </span>
        <b>{draft.title.trim() || "Título do desafio"}</b>
        <p>{draft.description.trim() || "A descrição curta aparece aqui."}</p>
        <div className="adm-hp-bar">
          <i style={{ width: "0%" }} />
        </div>
        <div className="adm-hp-card-row">
          <span>
            0 de {formatInt(target)} {metric?.unit ?? "ações"}
          </span>
          <em>+{formatInt(draft.reward_points || 0)} HP</em>
        </div>
      </div>
    </div>
  );
}
