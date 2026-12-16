import { useId, useState } from "react";

import { I } from "@/components/prototype/ui";
import { CONTRAST_MIN, formatRatio } from "@/lib/admin/contrast";
import { matchPair, pairContrast, POPUP_COLOR_PAIRS } from "@/lib/admin/popup-colors";

interface Props {
  background: string;
  text: string;
  onChange: (next: { buttonColor: string; buttonTextColor: string }) => void;
  errorBackground?: string;
  errorText?: string;
  disabled?: boolean;
}

/**
 * Cor do botão: pares prontos, e hex livre como saída.
 *
 * O molde é o dos seletores de Fundo e Ícone deste mesmo diálogo (botão com `role="radio"` dentro de
 * um `radiogroup`). O nome do par vai no `aria-label` e a amostra é `aria-hidden`, como no seletor de
 * cor das etiquetas da Comunidade: amostra sozinha não diz nada a quem ouve a tela.
 *
 * O aviso de contraste é AVISO, não bloqueio — a marca pode ter razão para uma combinação ousada.
 * Ele mostra a razão medida porque número dá para agir; "contraste baixo" não.
 */
export function PopupColorField({ background, text, onChange, errorBackground, errorText, disabled }: Props) {
  const ids = { bg: useId(), ink: useId() };
  const escolhido = matchPair(background, text);
  const vazio = !background && !text;
  // "Outra cor" fica aberta enquanto houver cor que não é par pronto, ou enquanto a pessoa a escolher.
  const [livre, setLivre] = useState(!vazio && !escolhido);
  const custom = livre || (!vazio && !escolhido);

  const razao = pairContrast(background, text);
  const baixo = razao !== null && razao < CONTRAST_MIN;

  return (
    <>
      <div className="adm-pop-cores" role="radiogroup" aria-label="Cor do botão">
        <button
          type="button"
          role="radio"
          aria-checked={vazio && !livre}
          aria-label="Cor do app"
          title="Cor do app"
          className="adm-pop-cor"
          data-app="true"
          disabled={disabled}
          onClick={() => {
            setLivre(false);
            onChange({ buttonColor: "", buttonTextColor: "" });
          }}
        >
          <span aria-hidden="true">Aa</span>
        </button>
        {POPUP_COLOR_PAIRS.map((par) => (
          <button
            key={par.key}
            type="button"
            role="radio"
            aria-checked={escolhido?.key === par.key && !livre}
            aria-label={par.label}
            title={par.label}
            className="adm-pop-cor"
            style={{ background: par.background, color: par.text }}
            disabled={disabled}
            onClick={() => {
              setLivre(false);
              onChange({ buttonColor: par.background, buttonTextColor: par.text });
            }}
          >
            <span aria-hidden="true">Aa</span>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          aria-label="Outra cor"
          title="Outra cor"
          className="adm-pop-cor"
          data-livre="true"
          disabled={disabled}
          onClick={() => setLivre(true)}
        >
          <I n="more" cls="sm" />
        </button>
      </div>

      {custom ? (
        <div className="adm-pop-cor-hex">
          <div className={`n4c ${errorBackground ? "bad" : ""}`}>
            <label className="n4l" htmlFor={ids.bg}>
              Fundo do botão
            </label>
            <input
              id={ids.bg}
              className="cm-in"
              value={background}
              onChange={(event) => onChange({ buttonColor: event.target.value, buttonTextColor: text })}
              placeholder="#9e2cfa"
              autoComplete="off"
              disabled={disabled}
              aria-invalid={errorBackground ? true : undefined}
            />
            {errorBackground ? <small className="nfe">{errorBackground}</small> : null}
          </div>
          <div className={`n4c ${errorText ? "bad" : ""}`}>
            <label className="n4l" htmlFor={ids.ink}>
              Cor do texto do botão
            </label>
            <input
              id={ids.ink}
              className="cm-in"
              value={text}
              onChange={(event) => onChange({ buttonColor: background, buttonTextColor: event.target.value })}
              placeholder="#ffffff"
              autoComplete="off"
              disabled={disabled}
              aria-invalid={errorText ? true : undefined}
            />
            {errorText ? <small className="nfe">{errorText}</small> : null}
          </div>
        </div>
      ) : null}

      {baixo && razao !== null ? (
        <small className="lvf-ct adm-pop-cor-aviso" role="status">
          <I n="alert" cls="sm" />
          Contraste de {formatRatio(razao)}, abaixo de {formatRatio(CONTRAST_MIN)}: para muita gente o texto do botão
          vai sumir no fundo. Veja na prévia — dá para publicar assim mesmo.
        </small>
      ) : null}
    </>
  );
}
