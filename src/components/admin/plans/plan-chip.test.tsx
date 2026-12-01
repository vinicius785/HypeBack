import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlanChip } from "./plan-chip";

describe("PlanChip", () => {
  it("mostra o nome do plano", () => {
    render(<PlanChip plan={{ code: "pro", name: "Pro" }} />);
    expect(screen.getByText("Pro")).toBeInTheDocument();
  });

  it("sem plano (agência) ou sem dado mostra um traço", () => {
    const { rerender } = render(<PlanChip plan={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    rerender(<PlanChip plan={undefined} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
