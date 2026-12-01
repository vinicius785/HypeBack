import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/workspace-context", () => ({ useWorkspacePermissions: () => ({ campaigns_read: true, campaigns_write: true }) }));
vi.mock("@/components/campaign-tabs/groups-tab", () => ({ GroupsTab: ({ campaignId }: { campaignId: string }) => <div>aberta {campaignId}</div> }));

import { CommunityGroupsSection, CommunityNewGroup } from "./community-groups-section";

const group = { id: "g1", name: "Grupo A", description: "", members_count: 3, auto_join_on_approval: true, remove_on_campaign_exit: false, share_url: "" };
const rows = [
  { campaignId: "c1", campaignTitle: "Sem grupo", groups: [], failed: false },
  { campaignId: "c2", campaignTitle: "Com grupo", groups: [group], failed: false },
];
const data = { rows, truncated: false, isLoading: false };

describe("Comunidade: grupos", () => {
  it("lista só os grupos que existem e abre o da campanha", () => {
    const onSelect = vi.fn();
    render(<CommunityGroupsSection campaignId="" onSelectCampaign={onSelect} data={data} />);
    expect(screen.getByText("Grupo A")).toBeInTheDocument();
    expect(screen.getByText("3 participantes")).toBeInTheDocument();
    expect(screen.queryByText("Sem grupo")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Grupo A"));
    expect(onSelect).toHaveBeenCalledWith("c2");
  });

  it("'Criar novo grupo' pede a campanha (só as sem grupo) e abre a dela", () => {
    const onSelect = vi.fn();
    render(<CommunityNewGroup rows={rows} onPick={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Criar novo grupo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Campanha do novo grupo" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Sem grupo"]);
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    fireEvent.mouseDown(screen.getByRole("option", { name: "Sem grupo" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(onSelect).toHaveBeenCalledWith("c1");
  });

  it("com campanha escolhida mostra a tela de grupos dela", () => {
    render(<CommunityGroupsSection campaignId="c2" onSelectCampaign={vi.fn()} data={data} />);
    expect(screen.getByText("aberta c2")).toBeInTheDocument();
  });
});
