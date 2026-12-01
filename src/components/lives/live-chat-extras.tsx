import { useRef, useState } from "react";

import { I } from "@/components/prototype/ui";
import type { LivePollDto } from "@/shared/types";

/**
 * Enquetes e arquivos no chat da live. O visual está pronto; o envio só liga quando a API tiver os endpoints
 * (hoje o chat da live aceita apenas texto de até 200 caracteres). Ver o contrato proposto à equipe da API.
 */
export const LIVE_CHAT_EXTRAS_ENABLED = true;
export const EXTRAS_SOON = "Disponível assim que a API de enquetes e arquivos da live estiver no ar.";

export interface LivePollOption {
  id: string;
  text: string;
  votes: number;
}
export interface LivePoll {
  id: string;
  question: string;
  options: LivePollOption[];
  status: "open" | "closed";
  /** Segundos restantes (`null` = sem limite). */
  secondsLeft?: number | null;
}

/** Enquete da API → o que o cartão desenha (segundos que faltam saem de `ends_at`). */
export function toLivePoll(dto: LivePollDto, now = Date.now()): LivePoll {
  const left = dto.ends_at ? Math.max(0, Math.round((new Date(dto.ends_at).getTime() - now) / 1000)) : null;
  return {
    id: dto.id,
    question: dto.question,
    status: dto.status,
    secondsLeft: dto.status === "open" ? left : null,
    options: dto.options.map((option) => ({ id: option.id, text: option.label, votes: option.votes })),
  };
}

export interface NewPoll {
  question: string;
  options: string[];
  durationSeconds: number | null;
}

const DURATIONS: Array<{ label: string; seconds: number | null }> = [
  { label: "1 min", seconds: 60 },
  { label: "3 min", seconds: 180 },
  { label: "5 min", seconds: 300 },
  { label: "Livre", seconds: null },
];

const FILE_MAX_BYTES = 10 * 1024 * 1024;
const FILE_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const FILE_LIMIT = 1;

export function validateChatFile(file: File): string | null {
  if (file.size > FILE_MAX_BYTES) return `"${file.name}" passa de 10 MB.`;
  if (!FILE_MIMES.includes(file.type)) return `"${file.name}": use imagem (JPEG, PNG, WebP) ou PDF.`;
  return null;
}

const formatSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Cartão de uma enquete: pergunta, barras por opção e o total de votos. */
export function LivePollCard({ poll, onClose, preview }: { poll: LivePoll; onClose?: () => void; preview?: boolean }) {
  const total = poll.options.reduce((sum, option) => sum + option.votes, 0);
  const top = Math.max(0, ...poll.options.map((option) => option.votes));
  return (
    <article className={`lch-poll${poll.status === "closed" ? " closed" : ""}${preview ? " preview" : ""}`} aria-label={`Enquete: ${poll.question || "sem pergunta"}`}>
      <header>
        <span className="lch-poll-tag">
          <I n="chart" cls="sm" />
          Enquete
        </span>
        <em className={poll.status === "open" ? "open" : ""}>{poll.status === "open" ? (preview ? "Prévia" : "Aberta") : "Encerrada"}</em>
      </header>
      <h4>{poll.question || "Sua pergunta aparece aqui"}</h4>
      <ul>
        {poll.options.map((option, index) => {
          const pct = total ? Math.round((option.votes / total) * 100) : 0;
          return (
            <li key={option.id} className={total && option.votes === top ? "lead" : ""}>
              <i style={{ width: `${pct}%` }} aria-hidden="true" />
              <span>{option.text || `Opção ${index + 1}`}</span>
              <b>{pct}%</b>
            </li>
          );
        })}
      </ul>
      <footer>
        <small>
          {total.toLocaleString("pt-BR")} {total === 1 ? "voto" : "votos"}
          {poll.status === "open" && poll.secondsLeft != null ? ` · ${Math.ceil(poll.secondsLeft / 60)} min restantes` : ""}
        </small>
        {poll.status === "open" && onClose ? (
          <button type="button" className="lch-lnk" onClick={onClose}>
            Encerrar enquete
          </button>
        ) : null}
      </footer>
    </article>
  );
}

/** Painel enxuto para abrir uma enquete, logo acima do campo de mensagem. */
export function PollBuilder({ onClose, onSubmit }: { onClose: () => void; onSubmit?: (poll: NewPoll) => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [duration, setDuration] = useState<number | null>(180);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const valid = question.trim().length >= 3 && filled.length >= 2;
  const canSend = valid && LIVE_CHAT_EXTRAS_ENABLED && !!onSubmit;

  const setOption = (index: number, value: string) => setOptions((list) => list.map((o, i) => (i === index ? value : o)));

  return (
    <section className="lch-pb" aria-label="Nova enquete">
      <header>
        <b>Nova enquete</b>
        <button type="button" className="lch-x" onClick={onClose} aria-label="Fechar">
          <I n="x" cls="sm" />
        </button>
      </header>

      <input className="lch-q" value={question} maxLength={140} onChange={(event) => setQuestion(event.target.value)} placeholder="Pergunta da enquete" aria-label="Pergunta da enquete" autoComplete="off" autoFocus />

      <ul className="lch-opts">
        {options.map((option, index) => (
          <li key={index}>
            <input value={option} maxLength={80} onChange={(event) => setOption(index, event.target.value)} placeholder={`Opção ${index + 1}`} aria-label={`Opção ${index + 1}`} autoComplete="off" />
            {options.length > 2 ? (
              <button type="button" className="lch-x" aria-label={`Remover opção ${index + 1}`} onClick={() => setOptions((list) => list.filter((_, i) => i !== index))}>
                <I n="x" cls="sm" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="lch-pb-row">
        {options.length < 6 ? (
          <button type="button" className="lch-add" onClick={() => setOptions((list) => [...list, ""])}>
            <I n="plus" cls="sm" />
            Opção
          </button>
        ) : (
          <span />
        )}
        <div className="lch-seg" role="radiogroup" aria-label="Duração da enquete">
          {DURATIONS.map((item) => (
            <button key={item.label} type="button" role="radio" aria-checked={duration === item.seconds} className={duration === item.seconds ? "on" : ""} onClick={() => setDuration(item.seconds)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="lch-pb-act">
        {!LIVE_CHAT_EXTRAS_ENABLED ? <small title={EXTRAS_SOON}>Em breve: depende da API</small> : <span />}
        <button type="button" className="btn out" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={!canSend} title={LIVE_CHAT_EXTRAS_ENABLED ? undefined : EXTRAS_SOON} onClick={() => onSubmit?.({ question: question.trim(), options: filled, durationSeconds: duration })}>
          Publicar
        </button>
      </div>
    </section>
  );
}

/** Arquivos escolhidos para o chat, em fichas que dá para remover. */
export function AttachTray({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  if (files.length === 0) return null;
  return (
    <ul className="lch-tray" aria-label="Arquivos a enviar">
      {files.map((file, index) => (
        <li key={`${file.name}-${index}`}>
          <span aria-hidden="true">
            <I n={file.type === "application/pdf" ? "file" : "image"} cls="sm" />
          </span>
          <div>
            <b title={file.name}>{file.name}</b>
            <small>{formatSize(file.size)}</small>
          </div>
          <button type="button" className="lch-x" aria-label={`Remover ${file.name}`} onClick={() => onRemove(index)}>
            <I n="x" cls="sm" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Botão de anexo + o input de arquivo escondido. */
export function useFilePicker(onPick: (files: File[]) => void) {
  const input = useRef<HTMLInputElement>(null);
  return {
    open: () => input.current?.click(),
    input: (
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={FILE_MIMES.join(",")}
        onChange={(event) => {
          onPick(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
    ),
  };
}
