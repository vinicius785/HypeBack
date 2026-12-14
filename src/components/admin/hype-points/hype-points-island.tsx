import { AdminIsland, AdminIslandStat } from "@/components/admin/platform";
import { FinancialPeriodControl } from "@/components/admin/financial/financial-period-control";
import { I } from "@/components/prototype/ui";
import { useAdminHypePointsSummary } from "@/hooks/admin/use-admin-hype-points";
import { figureText, formatDateRange, formatDateTime } from "@/lib/admin/format";
import type { AdminDateRange } from "@/shared/admin-platform.types";

import type { PeriodPresetId } from "@/components/admin/financial/financial-period";

import "@/styles/admin-notifications.css";

interface Props {
  period: AdminDateRange;
  today: string;
  preset: PeriodPresetId | null;
  onChange: (range: AdminDateRange) => void;
}

/**
 * "Ilha" (padrão `AdminIsland`) do resumo de Hype Points: à esquerda o período, que é o único filtro da tela e
 * antes ficava solto sobre o fundo; à direita, de relance, quanto existe em circulação e quanto foi emitido no
 * período. A seta abre uma folha com o resto dos números.
 *
 * Era a ÚNICA área do Admin sem ilha — Financeiro, Pessoas, Campanhas, Planos, Pop-ups, Saúde, Segurança,
 * Atendimento, Comunidade e Notificações têm a sua —, e por isso a tela parecia começar no nada.
 *
 * Os números repetem os das seções de baixo de propósito: é o que o Financeiro faz com a custódia. A consulta é a
 * MESMA da página (mesma chave, em cache), então a ilha não pede nada a mais ao servidor.
 */
export function AdminHypePointsIsland({ period, today, preset, onChange }: Props) {
  const summary = useAdminHypePointsSummary(period);
  const figures = summary.data?.figures;
  const text = (key: keyof NonNullable<typeof figures>) => (figures ? figureText(figures[key]) : "—");
  /**
   * A regra de cada número, nas palavras do SERVIDOR (`definition`), não nas minhas. Ela aparecia no "i" dos
   * cartões das seções "Em circulação" e "Movimento no período"; com elas fora, é aqui que a explicação vive,
   * senão o número passa a valer sem ninguém poder conferir o que ele conta.
   */
  const regra = (key: keyof NonNullable<typeof figures>) => figures?.[key].definition;

  return (
    <AdminIsland
      ariaLabel="Hype Points"
      className="isl-n adm-hpr-isl"
      sheetLabel="Resumo dos Hype Points"
      chevronLabel={{ open: "Abrir o resumo dos Hype Points", close: "Fechar o resumo dos Hype Points" }}
      start={<FinancialPeriodControl period={period} today={today} preset={preset} onChange={onChange} short />}
      end={
        <div className="isl-live" role="group" aria-label="Agora">
          <AdminIslandStat
            icon={<I n="zap" cls="sm" />}
            anim="bob"
            value={text("in_circulation")}
            label="Em circulação"
            hint={regra("in_circulation")}
          />
          <AdminIslandStat
            icon={<I n="arrup" cls="sm" />}
            anim="rise"
            tone="ok"
            value={text("issued")}
            label="Emitidos no período"
            hint={regra("issued")}
          />
        </div>
      }
      tools={
        summary.data ? (
          <span className="adm-hpr-stamp">
            {/* As datas ficam, e NÃO são repetição da faixa do controle: aquela é o período que a pessoa
                pediu, esta é o que o servidor apurou. Só coincidem depois que o novo resultado chega — e é
                justamente aí, enquanto não chega, que a diferença importa. Por isso a faixa do controle é que
                some dentro da ilha (admin-hype-points.css), não este carimbo.
                `isPlaceholderData`: o resultado anterior segue à vista enquanto o novo chega, e o carimbo não
                pode dizer que é do período novo antes de ele chegar. */}
            {summary.isPlaceholderData
              ? "Apurando o novo período…"
              : `Período apurado: ${formatDateRange(summary.data.period)} · gerado em ${formatDateTime(summary.data.generated_at)}`}
          </span>
        ) : null
      }
      /* A linha de baixo de cada número da folha é a `definition` do servidor, a mesma que ficava no "i" do
         cartão da seção. Sem ela, a linha fica vazia em vez de uma frase minha inventada no lugar. */
      sheet={
        <div className="adm-ntf-sheet">
          <div>
            <small>Pessoas com saldo</small>
            <b>{text("holders")}</b>
            <span>{regra("holders")}</span>
          </div>
          <div>
            <small>Em contas suspensas</small>
            <b>{text("in_circulation_suspended")}</b>
            <span>{regra("in_circulation_suspended")}</span>
          </div>
          <div>
            <small>Gastos no período</small>
            <b>{text("spent")}</b>
            <span>{regra("spent")}</span>
          </div>
          <div>
            <small>Estornados no período</small>
            <b>{text("reversed")}</b>
            <span>{regra("reversed")}</span>
          </div>
        </div>
      }
    />
  );
}
