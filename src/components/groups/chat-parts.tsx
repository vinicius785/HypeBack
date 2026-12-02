import { I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";

/** Peças das mensagens do chat de grupo, iguais no chat da campanha e no do Admin: foto, PDF, dia, hora e links. */

/** Foto da mensagem (abre grande em outra aba). */
export function PhotoView({ url }: { url: string }) {
  const href = getUploadUrl(url) ?? url;
  return (
    <a className="gatt-i" href={href} target="_blank" rel="noopener noreferrer" aria-label="Abrir foto">
      <img src={href} alt="Foto enviada ao grupo" loading="lazy" />
    </a>
  );
}

/** PDF como cartão (abre em outra aba). O storage guarda o arquivo com UUID, então o cartão usa um título genérico. */
export function PdfView({ url, index, total }: { url: string; index: number; total: number }) {
  const href = getUploadUrl(url) ?? url;
  return (
    <a className="gatt-f" href={href} target="_blank" rel="noopener noreferrer">
      <span aria-hidden="true">
        <I n="file" />
      </span>
      <span>
        <b>{total > 1 ? `Documento ${index}` : "Documento"}</b>
        <small>PDF · toque para abrir</small>
      </span>
    </a>
  );
}

export const chatTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

/** "Hoje", "Ontem" ou a data, para separar os dias no chat. */
export function chatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** Texto da mensagem com os links https clicáveis (abrem em outra aba, sem repassar a origem). */
export function renderChatContent(text: string) {
  return text.split(/(https:\/\/[^\s<]+)/g).map((part, i) =>
    /^https:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}
