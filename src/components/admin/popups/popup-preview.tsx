import { getUploadUrl } from "@/lib/utils/api";
import { normalizeHex } from "@/lib/admin/popup-colors";
import { rewardBadge, type PopupDraft } from "@/lib/admin/popup-form";

import { PopupIcon } from "./popup-icon";

/**
 * O pop-up como o app o mostra: cartão centralizado sobre o app escurecido. Muda na hora com o que
 * se escreve.
 *
 * Os números daqui (raio, tamanhos, proporções) imitam o APP de propósito — não são valores do kit
 * do Admin. No modo arte a imagem É o cartão, e o app só desenha o botão e o X por cima dela; por
 * isso a faixa tracejada, que marca onde esses dois ficam.
 */
export function PopupPreview({ draft }: { draft: PopupDraft }) {
  const image = draft.imageUrl ? (draft.imageUrl.startsWith("/") ? getUploadUrl(draft.imageUrl) : draft.imageUrl) : undefined;
  // A moldura segue o MODO, não a imagem: no modo arte sem imagem a prévia mostra a moldura 4:5
  // vazia, e não um cartão montado — que seria contradizer o formulário ao lado, onde Fundo e
  // Ícone já sumiram.
  const arte = draft.layout === "art";
  // Cor escolhida, ou a do app: é o que o contrato quer dizer com `null`.
  const corFundo = normalizeHex(draft.buttonColor);
  const corTexto = normalizeHex(draft.buttonTextColor);
  const cores = {
    ...(corFundo ? { "--pc-btn": corFundo } : {}),
    ...(corTexto ? { "--pc-btn-ink": corTexto } : {}),
  } as React.CSSProperties;
  const showButton = !!draft.buttonLabel.trim() && !!draft.screen;
  const reward = showButton && /^\d+$/.test(draft.rewardPoints.trim()) && Number(draft.rewardPoints) > 0 ? rewardBadge(draft.rewardPoints, draft.rewardLabel) : null;
  return (
    <figure className="adm-pop-pv" aria-label="Prévia do pop-up">
      <div className="adm-phone">
        <span className="adm-phone-ghost" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <div className="adm-pop-card" data-theme={draft.theme} data-arte={arte ? "true" : undefined} style={cores}>
          {arte ? (
            <>
              {image ? <img className="adm-pop-arte" src={image} alt="" /> : <span className="adm-pop-arte-vazia" aria-hidden="true">Suba a arte 4:5</span>}
              <span className="adm-pop-safe" aria-hidden="true" />
            </>
          ) : image ? (
            <img className="adm-pop-img" src={image} alt="" />
          ) : draft.icon ? (
            <span className="adm-pop-ic">
              <PopupIcon name={draft.icon} size={26} />
            </span>
          ) : null}
          {arte ? null : <b>{draft.title.trim() || "Título do pop-up"}</b>}
          {!arte && draft.body.trim() ? <p>{draft.body}</p> : null}
          {reward ? (
            <span className="adm-pop-reward">
              <PopupIcon name="star" size={12} />
              {reward}
            </span>
          ) : null}
          {showButton ? <span className="adm-pop-btn">{draft.buttonLabel.trim()}</span> : null}
          <span className="adm-pop-x">Fechar</span>
        </div>
      </div>
      <figcaption>{arte ? "Prévia: a faixa tracejada é onde o app põe o botão e o X." : "Prévia: assim o app mostra ao abrir."}</figcaption>
    </figure>
  );
}
