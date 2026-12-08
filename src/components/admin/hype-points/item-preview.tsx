import { I } from "@/components/prototype/ui";
import { formatInt } from "@/lib/admin/format";
import { ITEM_PLAN_LABEL, type MarketItemBody } from "@/shared/marketplace.types";

/** Prévia do cartão do item como o criador vê no marketplace do app. */
export function ItemPreview({ draft }: { draft: MarketItemBody }) {
  const cover = draft.images[0]?.url;
  const soldOut = draft.stock === 0;
  return (
    <div className="adm-phone">
      <span className="adm-phone-ghost" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <div className="adm-hp-card adm-hp-item">
        {draft.active ? null : <em className="adm-hp-off">Desativado</em>}
        <div className="adm-hp-item-img">
          {cover ? <img src={cover} alt="" /> : <I n="image" />}
          {draft.featured ? <em>Em destaque</em> : null}
        </div>
        <b>{draft.title.trim() || "Título do item"}</b>
        <p>{draft.short_description.trim() || "A descrição curta aparece aqui."}</p>
        <div className="adm-hp-card-row">
          <span>{draft.kind === "digital" ? "Benefício digital" : "Produto físico"}</span>
          {draft.min_plan !== "free" ? <span>Plano {ITEM_PLAN_LABEL[draft.min_plan]}+</span> : null}
        </div>
        <div className="adm-hp-item-buy" data-off={soldOut ? "true" : undefined}>
          {soldOut ? "Esgotado" : `${formatInt(draft.cost_points || 0)} HP`}
        </div>
      </div>
    </div>
  );
}
