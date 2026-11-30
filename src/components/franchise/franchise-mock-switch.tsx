import { useFranchiseMockRole } from "@/hooks/use-franchise";
import { FRANCHISE_IS_MOCK, getFranchiseMockRole, type FranchiseMockRole } from "@/shared/services/franchise";

import "@/styles/franchise.css";

const OPTIONS: ReadonlyArray<{ id: FranchiseMockRole; label: string }> = [
  { id: "franchisor", label: "Marca-mãe" },
  { id: "unit", label: "Unidade" },
];

/** Só enquanto os dados são simulados: escolhe de que lado da rede a tela é vista. Some quando a API real entrar. */
export function FranchiseMockSwitch() {
  const setRole = useFranchiseMockRole();
  if (!FRANCHISE_IS_MOCK) return null;
  const current = getFranchiseMockRole();
  return (
    <div className="pv">
      <div className="fr-mock" role="group" aria-label="Ver como (dados simulados)">
        <span>Dados simulados · ver como</span>
        {OPTIONS.map((o) => (
          <button key={o.id} type="button" aria-pressed={current === o.id} className={current === o.id ? "on" : ""} onClick={() => setRole(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
