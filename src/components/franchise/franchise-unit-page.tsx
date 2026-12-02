import { PageContainer, PageHeader } from "@/components/page/page-kit";
import { useFranchiseAccess } from "@/hooks/use-franchise";

import { FranchiseMockSwitch } from "./franchise-mock-switch";

import "@/styles/franchise.css";

const dateBR = (iso: string) => iso.split("-").reverse().join("/");

const SEES: ReadonlyArray<{ title: string; text: string }> = [
  { title: "Campanhas", text: "As campanhas da sua unidade, para acompanhar. A rede não cria nem altera campanhas por você." },
  { title: "Financeiro", text: "O saldo e as movimentações da sua unidade. Cada unidade paga com o próprio saldo." },
  { title: "Relatórios", text: "O desempenho da sua unidade nas campanhas." },
  { title: "Equipe", text: "Quem tem acesso à sua unidade. A rede pode adicionar e remover pessoas da equipe." },
];

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="pv">
      <section className="fr-card">
        <header>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </header>
        {children}
      </section>
    </div>
  );
}

/**
 * "Minha rede": a tela da UNIDADE (franqueado). Ela só enxerga o que é dela e o vínculo com a rede: nunca as outras unidades nem os
 * dados da marca-mãe. Mostra a rede, desde quando o vínculo existe e o que a rede acompanha da unidade. A unidade não sai da rede por conta
 * própria: só a marca-mãe adiciona e remove unidades. Não há convite dentro da
 * plataforma: a marca-mãe cadastra a unidade e o proprietário recebe só um e-mail para definir a senha e entrar com acesso de Marca.
 */
export function FranchiseUnitPage() {
  const { isUnit, franchisorName, unitName, since, loading } = useFranchiseAccess();

  if (loading) {
    return (
      <PageContainer>
        <PageHeader title="Minha rede" />
        <div className="pv">
          <p className="fr-note" role="status">Carregando…</p>
        </div>
      </PageContainer>
    );
  }

  if (!isUnit) {
    return (
      <PageContainer>
        <PageHeader title="Minha rede" subtitle="Sua unidade não faz parte de nenhuma rede no momento." />
        <Card title="Sem rede" description="Quando uma marca-mãe convidar a sua unidade, o convite aparece aqui.">
          <p className="fr-note">Nada para mostrar por enquanto.</p>
        </Card>
        <FranchiseMockSwitch />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="Minha rede" subtitle={`${unitName ?? "Sua unidade"} faz parte da rede ${franchisorName ?? ""}.`.trim()} />

      <Card title={franchisorName ?? "Sua rede"} description={since ? `Sua unidade foi cadastrada pela rede. Vínculo ativo desde ${dateBR(since)}.` : "Vínculo ativo."}>
        <dl className="fr-facts">
          <div>
            <dt>Sua unidade</dt>
            <dd>{unitName}</dd>
          </div>
          <div>
            <dt>Marca-mãe</dt>
            <dd>{franchisorName}</dd>
          </div>
          <div>
            <dt>Seu acesso</dt>
            <dd>Marca</dd>
          </div>
        </dl>
        <p className="fr-text">Você entra com o seu login e senha e usa a plataforma como uma Marca, com as suas campanhas, o seu saldo e a sua equipe. Só a rede cadastra e remove unidades.</p>
      </Card>

      <Card title="O que a rede vê da sua unidade" description="A rede acompanha estas áreas, só para ler. Os dados das outras unidades nunca aparecem para você, e os seus não aparecem para elas.">
        <ul className="fr-rows">
          {SEES.map((item) => (
            <li key={item.title}>
              <div>
                <b>{item.title}</b>
                <small>{item.text}</small>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <FranchiseMockSwitch />
    </PageContainer>
  );
}
