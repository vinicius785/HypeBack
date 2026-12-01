import "@testing-library/jest-dom";

import { vi } from "vitest";

// Franquias fica DESLIGADA em todos os testes, mesmo que `FRANCHISE_ENABLED` esteja `true` no arquivo (para olhar no preview): assim a
// suíte não depende de a flag estar de um jeito ou de outro. Os testes da tela de Franquias ligam a flag por conta própria.
vi.mock("@/shared/constants/franchise", () => ({ FRANCHISE_ENABLED: false }));

// O plano do workspace vem da API; nos testes a tela fica sem regra de plano (tudo liberado), a menos que o teste diga o contrário.
vi.mock("@/hooks/use-workspace-plan", () => ({
  useWorkspacePlan: () => ({ data: undefined }),
  usePlanGate: () => () => true,
  usePlanFeature: () => true,
}));
