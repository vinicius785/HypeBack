import { formatDateOrInstant, formatInt, formatPercent } from "@/lib/admin/format";
import type {
  CommunityAudience,
  CommunityContentMeta,
  CommunityLessonAudience,
  CommunityRetention,
} from "@/shared/community-content.types";

/** "3:25" ou "205" → segundos; vazio → null; inválido → undefined. */
export function parseDuration(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  const match = /^(?:(\d{1,3}):)?(\d{1,2})$/.exec(value) ?? /^(\d{1,4})$/.exec(value);
  if (!match) return undefined;
  if (match.length === 3 && match[2] !== undefined) {
    const minutes = Number(match[1] ?? 0);
    const seconds = Number(match[2]);
    return seconds < 60 ? minutes * 60 + seconds : undefined;
  }
  return Number(match[1]);
}

/** Segundos → "3:25". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Quem dá a aula: a plataforma quando vazio. */
export function instructorLabel(id: string | number | null | undefined): string {
  return id === null || id === undefined || id === "" ? "Plataforma" : `Usuário ${id}`;
}

// ---------------------------------------------------------------------------
// Audiência
// ---------------------------------------------------------------------------
//
// Nada aqui é retroativo: o servidor só conta a partir do dia em que a medição começou (`measuring_since`), e
// esse dia depende de o app atualizado estar no celular das pessoas. Por isso ZERO quer dizer "zero MEDIDO", e
// não "ninguém assistiu" — uma aula antiga aparece com zero por um tempo. Daí as duas regras abaixo:
//   - sem audiência, a tela não escreve NADA (não inventa zero);
//   - com audiência, a tela escreve o carimbo do dia em que a medição começou, ao lado dos números.

/** `1` → "1 reprodução"; `340` → "340 reproduções". */
function counted(value: number, one: string, many: string): string {
  return `${formatInt(value)} ${value === 1 ? one : many}`;
}

/**
 * "Medindo desde 01/12/2026". Sem a data não escreve nada — é o mesmo jeito do painel de crescimento
 * (`growth-block.tsx`, `generatedAtText`), que some com o carimbo quando o servidor não manda.
 */
export function measuringSinceText(meta: CommunityContentMeta | undefined): string | null {
  // `formatDateOrInstant`, e não `formatDate`: o contrato não fixa o formato, e uma data pura ("2026-12-01")
  // lida como instante UTC voltaria um dia no fuso de São Paulo.
  return meta?.measuring_since ? `Medindo desde ${formatDateOrInstant(meta.measuring_since)}` : null;
}

/**
 * "340 reproduções · 180 espectadores · 54% de retenção média".
 *
 * REPRODUÇÕES e ESPECTADORES são contagens diferentes: a primeira conta as reproduções (o servidor junta as de
 * uma mesma pessoa dentro de 5 minutos), a segunda conta pessoas distintas. Nunca chamar as duas de
 * "visualizações". A retenção média só entra quando existe: `null` quer dizer que ninguém começou, e nesse
 * caso escrever "0%" seria mentira.
 *
 * Devolve `null` quando o servidor não manda audiência nenhuma.
 */
export function audienceSummary(audience: CommunityAudience | CommunityLessonAudience | undefined): string | null {
  if (!audience) return null;
  const parts = [
    counted(audience.plays_count, "reprodução", "reproduções"),
    counted(audience.viewers_count, "espectador", "espectadores"),
  ];
  const retention = (audience as CommunityLessonAudience).retention;
  if (retention && typeof retention.average_percent === "number") {
    parts.push(`${formatPercent(retention.average_percent)} de retenção média`);
  }
  return parts.join(" · ");
}

/**
 * O funil da aula, para o "i": quantos começaram e quantos chegaram a cada pedaço, com a fatia de quem começou.
 * Sem ninguém que tenha começado, a fatia não aparece (não se divide por zero nem se escreve "0%").
 */
export function retentionRows(retention: CommunityRetention): Array<{ label: string; value: string }> {
  const share = (value: number) =>
    retention.started > 0 ? `${formatInt(value)} (${formatPercent((value / retention.started) * 100)})` : formatInt(value);
  return [
    { label: "Começaram", value: formatInt(retention.started) },
    { label: "Chegaram a 25%", value: share(retention.reached_25) },
    { label: "Chegaram a 50%", value: share(retention.reached_50) },
    { label: "Chegaram a 75%", value: share(retention.reached_75) },
    { label: "Chegaram a 95%", value: share(retention.reached_95) },
  ];
}

/**
 * O texto que explica a audiência, num lugar só: a mesma regra era escrita à mão nas duas telas, em redações
 * diferentes. O projeto já faz assim com texto de definição repetido (`CAMPAIGN_COLUMN_DEFINITIONS`,
 * `FIGURE_KIND_HELP`, `TIMELINE_HELP`).
 */
export const AUDIENCE_HELP = {
  /** Não repete o nome da coluna: o balão já se chama pelo cabeçalho, como as definições de campanha fazem. */
  plays: "Quantas vezes o conteúdo foi tocado. O servidor junta as reproduções de uma mesma pessoa dentro de 5 minutos.",
  viewers: "Pessoas diferentes que tocaram o conteúdo. Quem volta várias vezes conta uma vez só.",
  /**
   * Por que um zero aqui não quer dizer que ninguém viu. A frase se sustenta sozinha de propósito: `audience` e
   * `measuring_since` são campos independentes, então a data pode não estar na tela, e mandar a pessoa procurar
   * um carimbo que falta seria a mesma desonestidade que esta frase existe para evitar.
   */
  notRetroactive: "A contagem começa no dia em que a medição foi ligada; o que aconteceu antes não entra. Então zero quer dizer “nada medido”, e não “ninguém viu”.",
} as const;
