import { useRef, useState } from "react";

import { adminErrorMessage } from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";
import { uploadCommunityImage, uploadCommunityVideo } from "@/shared/services/groups";

interface Props {
  label: string;
  /**
   * A própria imagem abre a galeria, e o botão "Escolher imagem" some. Opção, não padrão: o
   * diálogo de pop-up usa este mesmo campo e não pediu para mudar. Com ela, a área da imagem vira
   * botão de verdade — teclado e leitor de tela continuam tendo o mesmo nome de antes.
   */
  pickOnClick?: boolean;
  kind: "image" | "video";
  /** Endereço já guardado (https ou /uploads/…). Vazio: nada enviado. */
  value: string;
  onChange: (url: string) => void;
  /**
   * Formato do quadro de prévia: capa da aula (16:9), reel e poster da inspiração (9:16),
   * quadrado (1:1) para foto de perfil, onde uma moldura deitada mostraria a foto errada, ou em pé
   * (4:5) para a arte do pop-up de abertura, que ocupa o cartão inteiro no app.
   */
  ratio: "16 / 9" | "9 / 16" | "1 / 1" | "4 / 5";
  hint?: string;
  /**
   * Esconde o botão "Remover". Para quem só pode **trocar** o arquivo, nunca apagá-lo: é o caso da
   * edição de personagem, onde a rota recusa foto vazia. Sem isto, clicar em "Remover" tiraria a
   * imagem da tela e não do servidor — a tela passaria a mostrar o que não é.
   */
  noRemove?: boolean;
  required?: boolean;
  /** Mostra o "campo obrigatório" depois de tentar salvar. */
  invalid?: boolean;
  disabled?: boolean;
  /** Só avisa que está enviando, para o diálogo travar o "Salvar". */
  onBusyChange?: (busy: boolean) => void;
  /** Confere o arquivo antes de enviar (ex.: dimensões da imagem). Devolve o motivo da recusa, ou `null` se serve. */
  validate?: (file: File) => Promise<string | null>;
  /** Chamado depois do envio, com o arquivo e o endereço guardado (ex.: tirar a capa do vídeo). */
  onUploaded?: (file: File, url: string) => void | Promise<void>;
}

/** Envia o arquivo na hora (imagem até 5 MB, vídeo até 100 MB) e guarda só o endereço devolvido, com prévia no formato certo. */
export function MediaUploadField({ label, kind, value, onChange, ratio, hint, noRemove, required, invalid, disabled, onBusyChange, validate, onUploaded, pickOnClick }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = value ? (value.startsWith("/") ? getUploadUrl(value) : value) : undefined;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    onBusyChange?.(true);
    try {
      const problem = await validate?.(file);
      if (problem) {
        setError(problem);
        return;
      }
      const uploaded = kind === "video" ? await uploadCommunityVideo(file) : await uploadCommunityImage(file);
      onChange(uploaded.url);
      await onUploaded?.(file, uploaded.url);
    } catch (failure) {
      setError(adminErrorMessage(failure, kind === "video" ? "Não foi possível enviar o vídeo." : "Não foi possível enviar a imagem."));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      if (input.current) input.current.value = "";
    }
  };

  const pickLabel = value ? "Trocar arquivo" : kind === "video" ? "Escolher vídeo" : "Escolher imagem";

  return (
    <div className="adm-field adm-media">
      <label>
        {label} {required ? null : <span>opcional</span>}
      </label>
      <div className="adm-media-row">
        <div
          className="adm-media-pv"
          style={{ aspectRatio: ratio }}
          data-ratio={ratio === "9 / 16" ? "tall" : ratio === "1 / 1" ? "square" : ratio === "4 / 5" ? "portrait" : "wide"}
          data-pick={pickOnClick || undefined}
          aria-busy={busy || undefined}
          role={pickOnClick ? "button" : undefined}
          tabIndex={pickOnClick && !(disabled || busy) ? 0 : undefined}
          aria-label={pickOnClick ? pickLabel : undefined}
          aria-disabled={pickOnClick && (disabled || busy) ? true : undefined}
          onClick={pickOnClick && !(disabled || busy) ? () => input.current?.click() : undefined}
          onKeyDown={
            pickOnClick && !(disabled || busy)
              ? (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    input.current?.click();
                  }
                }
              : undefined
          }
        >
          {src && kind === "video" ? (
            <video src={src} muted playsInline controls preload="metadata" aria-label={`Prévia: ${label}`} />
          ) : src ? (
            <img src={src} alt={`Prévia: ${label}`} />
          ) : (
            <span className="adm-media-empty" aria-hidden="true">
              <I n={kind === "video" ? "video" : "image"} />
            </span>
          )}
          {busy ? <span className="adm-media-busy">Enviando…</span> : null}
        </div>
        <div className="adm-media-act">
          {pickOnClick ? null : (
            <button type="button" className="btn out adm-btn-sm" disabled={disabled || busy} onClick={() => input.current?.click()}>
              {pickLabel}
            </button>
          )}
          {value && !noRemove ? (
            <button type="button" className="btn out adm-btn-sm" disabled={disabled || busy} onClick={() => onChange("")}>
              Remover
            </button>
          ) : null}
          {hint ? <small>{hint}</small> : null}
          {invalid && !value ? (
            <small className="adm-media-err" role="alert">
              Envie este arquivo para continuar.
            </small>
          ) : null}
          {error ? (
            <small className="adm-media-err" role="alert">
              {error}
            </small>
          ) : null}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={kind === "video" ? "video/mp4,video/quicktime,video/x-m4v,video/webm" : "image/jpeg,image/png,image/webp"}
        onChange={(event) => void pick(event.target.files?.[0])}
      />
    </div>
  );
}
