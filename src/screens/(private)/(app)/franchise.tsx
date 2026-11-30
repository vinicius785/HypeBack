import { createFileRoute, Navigate } from "@tanstack/react-router";

import { FranchisePage } from "@/components/franchise/franchise-page";
import { FranchiseUnitPage } from "@/components/franchise/franchise-unit-page";
import { useFranchiseAccess } from "@/hooks/use-franchise";

export const Route = createFileRoute("/(private)/(app)/franchise")({
  component: FranchiseRoute,
});

/**
 * A marca-mãe vê "Franquias"; a unidade da rede vê "Minha rede". Quem não faz parte de nenhuma rede (ou com a flag desligada) volta ao
 * Início, sem nada de franquia. Com dados simulados a unidade que saiu da rede continua nesta tela (para dar para trocar de lado).
 */
function FranchiseRoute() {
  const { isFranchisor, isUnit, loading } = useFranchiseAccess();
  if (loading) return null;
  if (isFranchisor) return <FranchisePage />;
  if (isUnit) return <FranchiseUnitPage />;
  return <Navigate to="/" replace />;
}
