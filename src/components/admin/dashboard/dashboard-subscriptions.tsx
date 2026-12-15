import type { UseQueryResult } from "@tanstack/react-query";

import { AdminEmptyState, AdminInfoPopover, AdminSection, AdminSkeleton } from "@/components/admin/platform";
import { figureText, formatInt } from "@/lib/admin/format";
import type { AdminFounderSeats } from "@/shared/admin-plans.types";
import type { AdminOverview, AdminSubscriptionFigures } from "@/shared/admin-platform.types";

import "@/styles/admin-growth.css";

/**
 * Assinaturas no Dashboard: quem paga, quem está de cortesia e o que pede olho — nos DOIS públicos que o
 * contrato dos planos tem (`AdminPlanAudience`): `workspace` são as marcas, `user` são os criadores.
 *
 * Uma faixa de KPI por público, do design system (§8.3: de 2 a 5 células de mesmo peso, um "i" por faixa e não
 * por número), que é a forma de "Base ativa" e a mesma que as telas de produção usam com duas faixas. Não virou
 * um quinto cartão na faixa de cima, que é uma grade de 4 colunas fixas (`admin-dashboard.css:125`) onde o
 * quinto cairia sozinho numa segunda linha.
 *
 * `overview.subscriptions` é OPCIONAL: a API ainda não devolve nada disto. Ausente quer dizer "não sei", nunca
 * "não tem", então a seção diz isso em uma frase em vez de enfileirar dez "Não apurado" — que parecem defeito.
 * Quando a API passar a mandar, as faixas aparecem sozinhas, sem mexer aqui; e um número que o servidor não
 * consiga apurar chega com `kind: "unavailable"` e vira "Não apurado" só naquela célula.
 *
 * Recebe a CONSULTA, não só o dado: sem dado ainda são três coisas diferentes — carregando, falhou e o campo
 * não veio — e dizer "o servidor não envia" nas três seria mentira em duas. Carregando mostra esqueleto, como
 * `GrowthBlock` faz nas outras seções. Falha não repete o erro: é a MESMA consulta do Resumo, que já mostra um
 * aviso com "Tentar de novo" no alto da página; um segundo aviso da mesma falha é barulho.
 */
export function DashboardSubscriptions({
  query,
  seats,
}: {
  query: UseQueryResult<AdminOverview, unknown>;
  /* As vagas vêm de OUTRA rota, então de outra consulta — e chegam prontas, como `query`: esta seção lê e desenha,
     quem busca é a página. Opcional porque a faixa só existe onde há plano com limite. */
  seats?: UseQueryResult<AdminFounderSeats, unknown>;
}) {
  const { data, isPending, isError } = query;
  if (isError && !data) return null;
  const subs = data?.subscriptions;

  return (
    <AdminSection
      title="Assinaturas"
      description="Quem paga pelo plano, quem está de cortesia e o que precisa de olho — nas marcas e nos criadores."
    >
      {isPending && !data ? (
        <div aria-busy="true" aria-label="Carregando">
          <AdminSkeleton height={200} radius={16} />
        </div>
      ) : subs ? (
        <>
          <Faixa titulo="Marcas" figuras={subs.workspace} />
          <Faixa titulo="Criadores" figuras={subs.user} />
        </>
      ) : (
        <AdminEmptyState
          compact
          title="Ainda não medimos as assinaturas"
          description="O servidor ainda não envia estes números, nem das marcas nem dos criadores. Assim que enviar, eles aparecem aqui."
        />
      )}
      {seats ? <Vagas seats={seats} /> : null}
    </AdminSection>
  );
}

/**
 * As vagas de um plano com limite — hoje o Founder, 100 compartilhadas entre o mensal e o anual.
 *
 * Fica calada em três casos, e cada silêncio tem motivo:
 * 1. a consulta falhou — inclusive porque a rota ainda não existe: a seção não acusa uma falha que não é do
 *    usuário nem dá para ele resolver, do mesmo jeito que a seção toda não repete o erro do Resumo;
 * 2. o plano não tem limite, e a API manda tudo nulo: "0 de 0 vagas" seria um número inventado;
 * 3. ainda carregando: nada. Um esqueleto aqui apareceria e sumiria em TODA carga enquanto a rota não existe,
 *    dando um salto de layout a cada visita por um número que não vem; e quando ela existir, piscaria embaixo do
 *    esqueleto que a seção inteira já mostra. A faixa simplesmente entra quando o número chega.
 */
function Vagas({ seats }: { seats: UseQueryResult<AdminFounderSeats, unknown> }) {
  const { data, isPending, isError } = seats;
  if (isError || isPending) return null;
  if (data?.total == null || data.used == null) return null;

  return (
    <div className="adm-gr-kpi">
      <p className="adm-gr-kpi-lab">Vagas do Founder</p>
      <div className="adm-gr-kpi-strip">
        <div className="adm-gr-kpi-cell">
          <span className="adm-gr-kpi-k">Ocupadas</span>
          <b>
            {formatInt(data.used)} de {formatInt(data.total)}
          </b>
          <small>mensal e anual juntos</small>
        </div>
        <div className="adm-gr-kpi-cell">
          <span className="adm-gr-kpi-k">Livres</span>
          <b>{data.remaining == null ? "Não apurado" : formatInt(data.remaining)}</b>
          <small>ainda à venda</small>
        </div>
      </div>
    </div>
  );
}

/* `figuras` chega opcional de propósito: se a API entregar um público antes do outro — ela está construindo
   isto agora —, o que falta vira uma linha honesta e o que veio continua na tela. Sem isto, meio contrato
   derruba o Dashboard inteiro. */
function Faixa({ titulo, figuras }: { titulo: string; figuras: AdminSubscriptionFigures | undefined }) {
  if (!figuras) {
    return (
      <p className="adm-gr-kpi-lab">
        {titulo}: ainda não medimos.
      </p>
    );
  }
  /* Só quando há regra para contar: um "i" que abre vazio é pior que nenhum. */
  const comRegra = CELULAS.filter(({ id }) => figuras[id]?.definition);

  return (
    <div className="adm-gr-kpi">
      <p className="adm-gr-kpi-lab">
        {titulo}
        {comRegra.length > 0 ? (
          <AdminInfoPopover triggerLabel={`Como os números de ${titulo.toLowerCase()} são apurados`}>
            {comRegra.map(({ id, label }) => (
              <AdminInfoPopover.Paragraph key={id}>
                <strong>{label}:</strong> {figuras[id].definition}
              </AdminInfoPopover.Paragraph>
            ))}
          </AdminInfoPopover>
        ) : null}
      </p>
      <div className="adm-gr-kpi-strip">
        {CELULAS.map(({ id, label, nota }) => (
          <div key={id} className="adm-gr-kpi-cell">
            <span className="adm-gr-kpi-k">{label}</span>
            <b>{figureText(figuras[id])}</b>
            <small>{nota}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A ordem é a da leitura: quem paga primeiro, o que pede ação por último. */
const CELULAS: ReadonlyArray<{ id: keyof AdminSubscriptionFigures; label: string; nota: string }> = [
  { id: "paying", label: "Pagando", nota: "assinatura do site" },
  { id: "courtesy", label: "Cortesia", nota: "concedida pelo Admin" },
  { id: "new_in_period", label: "Novas", nota: "no período" },
  { id: "past_due", label: "Em atraso", nota: "pagamento pendente" },
  { id: "pending_change", label: "Mudança marcada", nota: "troca ou cancelamento" },
];
