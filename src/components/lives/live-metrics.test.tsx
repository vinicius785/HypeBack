import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LiveMetrics } from "./live-metrics";

describe("LiveMetrics: duração", () => {
  it("live encerrada com duração mostra o tempo", () => {
    render(<LiveMetrics views={3} likes={1} durationSeconds={3725} />);
    expect(screen.getByText("Duração")).toBeInTheDocument();
    expect(screen.getByText("1h 2m")).toBeInTheDocument();
  });

  it("live encerrada sem duração registrada (null) mostra “—”", () => {
    render(<LiveMetrics views={3} likes={1} durationSeconds={null} />);
    expect(screen.getByText("Duração")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("live no ar (sem durationSeconds) não mostra Duração", () => {
    render(<LiveMetrics views={3} likes={1} isLive />);
    expect(screen.queryByText("Duração")).not.toBeInTheDocument();
    expect(screen.getByText("Pico")).toBeInTheDocument();
  });
});
