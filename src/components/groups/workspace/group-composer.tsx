import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { toast } from "sonner";

import { I } from "@/components/prototype/ui";

/** Arquivo escolhido para a próxima mensagem; sobe no envio. */
export interface ComposerFile {
  id: string;
  file: File;
  kind: "image" | "pdf" | "video";
  /** Prévia (objectURL) das fotos. */
  preview?: string;
}

/** O que cada tipo de grupo aceita anexar. */
export interface ComposerRules {
  /** Tipos aceitos (mime). */
  accept: readonly string[];
  maxBytes: number;
  /** Quantos PDFs por mensagem (0 = não aceita PDF). */
  maxPdfs: number;
  /** Aceita vídeo (um por mensagem, no lugar da foto). */
  allowVideo?: boolean;
  /** Texto do "Solte para anexar". */
  dropHint: string;
}

export interface GroupComposerHandle {
  addFiles: (files: File[]) => void;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

/**
 * Barra de escrever do chat de um grupo: clipe, texto (Enter envia, Shift+Enter quebra a linha, cola foto), bandeja dos anexos
 * escolhidos e o botão de enviar. A mesma nos grupos de campanha e nos do Admin; o que muda são as regras de anexo
 * (`rules`) e o que o envio faz (`onSend`, que sobe os arquivos e manda a mensagem e lança erro se falhar: a barra só limpa
 * quando dá certo).
 */
export const GroupComposer = forwardRef<GroupComposerHandle, {
  rules: ComposerRules;
  onSend: (text: string, files: ComposerFile[]) => Promise<void>;
  /** Enviando fora da barra (ex.: lendo o vídeo): bloqueia o envio. */
  busy?: boolean;
  placeholder?: string;
  /** Avisa quando a barra está enviando: o diálogo que a contém não fecha no meio do envio. */
  onPendingChange?: (pending: boolean) => void;
}>(function GroupComposer({ rules, onSend, busy = false, placeholder, onPendingChange }, ref) {
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<ComposerFile[]>([]);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<ComposerFile[]>([]);
  filesRef.current = files;
  useEffect(() => () => filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)), []);
  useEffect(() => {
    onPendingChange?.(pending);
    return () => onPendingChange?.(false);
  }, [pending, onPendingChange]);

  const addFiles = (list: File[]) => {
    const next = [...files];
    for (const file of list) {
      const isImage = file.type.startsWith("image/");
      const isVideo = file.type.startsWith("video/");
      if (!rules.accept.includes(file.type) || (isVideo && !rules.allowVideo)) {
        toast.error(`${file.name}: formato não aceito neste grupo.`);
        continue;
      }
      if (file.size > rules.maxBytes) {
        toast.error(`${file.name}: o limite é de ${mb(rules.maxBytes)} por arquivo.`);
        continue;
      }
      const hasMedia = next.some((f) => f.kind !== "pdf");
      if ((isImage || isVideo) && hasMedia) {
        toast.error(rules.allowVideo ? "Uma foto ou um vídeo por mensagem." : "Só uma foto por mensagem.");
        continue;
      }
      if (!isImage && !isVideo && next.filter((f) => f.kind === "pdf").length >= rules.maxPdfs) {
        toast.error(`No máximo ${rules.maxPdfs} PDFs por mensagem.`);
        continue;
      }
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${next.length}`,
        file,
        kind: isImage ? "image" : isVideo ? "video" : "pdf",
        preview: isImage ? URL.createObjectURL(file) : undefined,
      });
    }
    setFiles(next);
  };
  useImperativeHandle(ref, () => ({ addFiles }));

  const removeFile = (id: string) =>
    setFiles((cur) => {
      cur.filter((f) => f.id === id).forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
      return cur.filter((f) => f.id !== id);
    });

  const canSend = (draft.trim().length > 0 || files.length > 0) && !pending && !busy;
  const submit = async () => {
    if (!canSend) return;
    setPending(true);
    try {
      await onSend(draft.trim(), files);
      setDraft("");
      files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
      setFiles([]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar a mensagem.");
    } finally {
      setPending(false);
    }
  };

  const maxFiles = rules.maxPdfs + 1;
  return (
    <form
      className="gchat-c"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {files.length > 0 ? (
        <ul className="gtray" aria-label="Arquivos a enviar">
          {files.map((f) => (
            <li key={f.id} className={f.preview ? "img" : "pdf"}>
              {f.preview ? <img src={f.preview} alt="" /> : <I n={f.kind === "video" ? "video" : "file"} />}
              {!f.preview ? (
                <span>
                  <b title={f.file.name}>{f.file.name}</b>
                  <small>
                    {f.kind === "video" ? "Vídeo" : "PDF"} · {formatBytes(f.file.size)}
                  </small>
                </span>
              ) : null}
              <button type="button" aria-label={`Remover ${f.file.name}`} disabled={pending} onClick={() => removeFile(f.id)}>
                <I n="x" cls="sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="gchat-r">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={rules.accept.join(",")}
          style={{ display: "none" }}
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <button
          type="button"
          className="gclip"
          aria-label={rules.allowVideo ? "Anexar foto, vídeo ou PDF" : "Anexar fotos ou PDFs"}
          title={rules.allowVideo ? "Anexar foto, vídeo ou PDF" : "Anexar fotos ou PDFs"}
          disabled={pending || busy || files.length >= maxFiles}
          onClick={() => inputRef.current?.click()}
        >
          <I n="paperclip" cls="sm" />
        </button>
        <textarea
          rows={1}
          maxLength={2000}
          value={draft}
          aria-label="Mensagem para o grupo"
          placeholder={placeholder ?? (files.length > 0 ? "Legenda (opcional)…" : "Escreva uma mensagem, aviso ou link HTTPS…")}
          onChange={(event) => setDraft(event.target.value)}
          onInput={(event) => {
            const el = event.currentTarget;
            el.style.height = "auto";
            el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
          }}
          onPaste={(event) => {
            const pasted = Array.from(event.clipboardData.files);
            if (pasted.length > 0) {
              event.preventDefault();
              addFiles(pasted);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <button type="submit" className="gsend" aria-label="Enviar mensagem" disabled={!canSend}>
          {pending ? <span className="gspin" aria-hidden="true" /> : <I n="send" cls="sm" />}
        </button>
      </div>
    </form>
  );
});
