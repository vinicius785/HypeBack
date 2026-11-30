import { AdminSection } from "@/components/admin/platform";
import {
  useGrowthProfile,
} from "@/hooks/admin/use-admin-growth";

import { BarList, PieChart } from "./growth-charts";
import { BrazilMap } from "./brazil-map";
import { GrowthBlock } from "./growth-block";
import {
  GENDER_LABEL,
  labelOf,
  nicheName,
} from "./growth-format";

const NICHE_TOP = 5;

/** Os que informaram, do maior para o menor; "não informado" por último (não é um gênero, é a falta dele). */
function sortGender<T extends { key: string; count: number }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => Number(a.key === "not_informed") - Number(b.key === "not_informed") || b.count - a.count);
}

/** Cor de cada gênero na pizza: os que informaram em destaque, "não informado" no cinza mais claro. */
const GENDER_TONE: Record<string, number> = { female: 1, male: 0, other: 3, prefer_not_to_say: 4, not_informed: 5 };

/** Perfil das contas ativas: redes, gênero, nicho, local e seguidores por rede. */
export function ProfileSection() {
  const query = useGrowthProfile();
  return (
    <AdminSection title="Perfil dos criadores" description="Quem são as contas ativas.">
      <GrowthBlock query={query} skeletonHeight={260}>
        {(p) => {
          const noNiche = p.no_niche > 0 ? [{ key: "no-niche", label: "Sem nicho informado", value: p.no_niche }] : [];
          return (
            <div className="adm-prof">
              <div className="adm-gr-block">
                <h3 className="adm-gr-sub">Gênero</h3>
                <PieChart
                  label="Criadores por gênero"
                  slices={sortGender(p.gender).map((g) => ({ key: g.key, label: labelOf(GENDER_LABEL, g.key), value: g.count, tone: GENDER_TONE[g.key] }))}
                />
              </div>
              <div className="adm-gr-block">
                <h3 className="adm-gr-sub">Região</h3>
                <BrazilMap label="Criadores por estado" total={p.accounts} states={p.states} />
              </div>
              <div className="adm-gr-block">
                <h3 className="adm-gr-sub">Nichos mais comuns</h3>
                <BarList
                  label="Criadores por nicho"
                  total={p.accounts}
                  rows={[...p.niches.slice(0, NICHE_TOP).map((n) => ({ key: String(n.id), label: nicheName(n.name, n.parent_id), value: n.count })), ...noNiche]}
                />
              </div>
            </div>
          );
        }}
      </GrowthBlock>
    </AdminSection>
  );
}
