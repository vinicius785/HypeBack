import "@testing-library/jest-dom";

import { vi } from "vitest";

// Franquias fica DESLIGADA em todos os testes, mesmo que `FRANCHISE_ENABLED` esteja `true` no arquivo (para olhar no preview): assim a
// suíte não depende de a flag estar de um jeito ou de outro. Os testes da tela de Franquias ligam a flag por conta própria.
vi.mock("@/shared/constants/franchise", () => ({ FRANCHISE_ENABLED: false }));
