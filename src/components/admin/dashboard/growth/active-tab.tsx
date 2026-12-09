import { AdminInfoPopover, AdminSection } from "@/components/admin/platform";
import { useGrowthActive } from "@/hooks/admin/use-admin-growth";
import { formatInt, formatPercent } from "@/lib/admin/format";

import { ChartNote } from "./growth-charts";
import { GrowthBlock } from "./growth-block";
import { ACTIVE_WINDOW_LABEL } from "./growth-format";

/** O rótulo da janela. Uma janela que a API passe a mandar e que ninguém nomeou (45, digamos) cai no "N dias"
    em vez de virar "janela de undefined" no texto do "i" — o tipo promete cinco chaves, a resposta não.
    (`labelOf` também não serviria: ele recebe `Record<string, string>` e este mapa é indexado por número.) */
const windowLabel = (days: number): string => ACTIVE_WINDOW_LABEL[days] ?? `${days} dias`;

/** O que "ativo" quer dizer aqui, em toda definição do "i": a regra é a mesma, muda só a janela. */
const USO_DO_APP = "Vale só o uso do app — acesso ao Backoffice ou ao site não entra.";

/** Quantos criadores usaram o app em cada janela, e quem usou em 90 dias mas sumiu nos últimos 30. */
export function ActiveSection() {
  const query = useGrowthActive();

  return (
    <AdminSection
      className="adm-gr-active"
      title="Base ativa"
      description="Quantos criadores usaram o app em cada janela de tempo."
    >
      <GrowthBlock query={query} skeletonHeight={260}>
        {(active) => {
          return (
          <>
            {/* KPI strip do design system (§8.3): 2 a 5 células IGUAIS separadas por divisor, numa
                faixa só, com rótulo em caixa-alta e valor moderado. Não é invenção minha — é a
                forma que o documento manda para "vários números de mesmo peso", e é a que as telas
                de produção usam (exemplos/12-time.png tem duas faixas assim).

                O que havia antes aqui errava três regras do documento de uma vez: seis números num
                bloco (§8.3 proíbe mais de cinco), hierarquia por caixa e ícone em vez de
                tipografia e espaço (§1), e superfície de raio 28 (§7 proíbe valor arbitrário).

                Um "i" por faixa, não por número: as definições são as mesmas para as cinco
                janelas, e cinco ícones repetindo a mesma regra era metade da poluição. */}
            <div className="adm-gr-kpi">
              <p className="adm-gr-kpi-lab">
                Usaram o app
                <AdminInfoPopover triggerLabel="O que conta como ativo">
                  <AdminInfoPopover.Paragraph>{USO_DO_APP}</AdminInfoPopover.Paragraph>
                  <AdminInfoPopover.Paragraph>
                    A fatia é sobre a base: o total de contas de criador do app, ativas ou não.
                  </AdminInfoPopover.Paragraph>
                </AdminInfoPopover>
              </p>
              <div className="adm-gr-kpi-strip">
                {active.windows.map((w) => (
                  <div key={w.days} className="adm-gr-kpi-cell">
                    <span className="adm-gr-kpi-k">{windowLabel(w.days)}</span>
                    <b>{formatInt(w.count)}</b>
                    <small>{formatPercent(w.pct_of_accounts)} da base</small>
                  </div>
                ))}
              </div>
            </div>

            {/* Faixa própria porque NÃO é uma janela: as cinco respondem "quantos usaram", esta
                responde "quantos pararam". Também é o que mantém a faixa de cima em cinco células,
                o teto do §8.3. A tela Time faz igual: "Agora" numa faixa, "Neste mês" em outra. */}
            <div className="adm-gr-kpi adm-gr-kpi-sec">
              <p className="adm-gr-kpi-lab">Deixaram de usar</p>
              <div className="adm-gr-kpi-strip">
                <div className="adm-gr-kpi-cell">
                  <span className="adm-gr-kpi-k">30 a 90 dias</span>
                  <b>{formatInt(active.churned_30_90)}</b>
                  <small>Usaram em 90 dias, não nos últimos 30</small>
                </div>
              </div>
            </div>

            {/* Só a base. O "vale só o uso do app" já está no "i" de cada número desta seção —
                escrevê-lo aqui de novo era a terceira vez que a mesma regra aparecia na tela. */}
            <ChartNote>Base de {formatInt(active.accounts)} contas de criador.</ChartNote>

            </>
          );
        }}
      </GrowthBlock>
    </AdminSection>
  );
}
