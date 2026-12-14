import { useEffect, useRef } from "react";
import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router";

import { WorkspaceProvider, useWorkspaceContext } from "@/contexts/workspace-context";
import { MyInvitesPanel } from "@/components/workspace-invites/my-invites";
import { PlanBlockAction } from "@/components/plan-block-action";
import { PlatformInviteCard } from "@/components/workspace-invites/platform-invite-card";
import { Sidebar } from "@/components/sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { Header } from "@/components/header";
import { TeamChatProvider } from "@/components/team-chat/team-chat-provider";
import {
  WorkspaceStateContent,
  WorkspaceStateTop,
} from "@/components/workspace-state/workspace-state-slots";

export const Route = createFileRoute("/(private)/(app)")({
  component: RouteComponent,
});

/** Quem já tem marca e recebe outro convite o vê aqui, em qualquer tela; sem marca, o convite fica na tela inicial. */
function InvitesBanner() {
  const { selectedWorkspace } = useWorkspaceContext();
  return selectedWorkspace ? <MyInvitesPanel compact /> : null;
}

function RouteComponent() {
  const { pathname } = useLocation();
  // O <main> é o mesmo elemento em todas as páginas: sem isso, a rolagem da
  // página anterior continua e o cabeçalho da nova abre cortado.
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // Sem título padrão: cada página nova traz o próprio título. O "Início" que valia para tudo aparecia sobre as telas
  // que ninguém lembrou de listar (Marcas, Elenco).
  let title = "";

  if (pathname === "/campaigns") {
    title = "Campanhas";
  } else if (pathname === "/campaigns/new") {
    title = "Criação de campanha";
  } else if (pathname.includes("/influencer/")) {
    title = "Perfil do criador";
  } else if (pathname.includes("/edit")) {
    title = "Editar campanha";
  } else if (pathname.startsWith("/campaigns/")) {
    title = "Detalhes da campanha";
  } else if (pathname === "/settings") {
    title = "Configurações";
  } else if (pathname === "/workspace/settings") {
    title = "Gerenciar workspace";
  } else if (pathname === "/financial") {
    title = "Financeiro";
  } else if (pathname === "/lives/new") {
    title = "Nova live";
  } else if (pathname.startsWith("/lives/")) {
    title = "Sala de controle";
  } else if (pathname === "/lives") {
    title = "Comunidade";
  }

  // Páginas já portadas para o novo visual trazem o próprio título.
  const ownTitle =
    pathname === "/" ||
    pathname === "/campaigns" ||
    pathname === "/creators" ||
    (pathname.startsWith("/lives/") && pathname !== "/lives/new") ||
    pathname === "/lives" ||
    pathname === "/financial" ||
    pathname === "/workspace/settings" ||
    pathname === "/settings" ||
    (pathname.startsWith("/campaigns/") && !pathname.includes("/influencer/"));
  if (ownTitle || pathname === "/lives/new" || pathname.includes("/influencer/")) title = "";
  // Detalhe da campanha: a barra do topo (voltar + ações) é da própria página.
  const detailOwnsTop =
    pathname.startsWith("/campaigns/") && !pathname.includes("/influencer/");

  return (
    <WorkspaceProvider>
      {/* Não desenha nada: põe o botão "Gerenciar plano" no aviso de bloqueio por plano, só para quem pode. */}
      <PlanBlockAction />
      {/* Socket do chat da equipe acima das páginas: o botão de chat do topo troca de tela (Header x detalhe da campanha)
          e a conexão não pode cair junto. */}
      <TeamChatProvider>
        <div className="grid h-screen grid-cols-[252px_1fr] gap-4 bg-canvas p-4 max-[1100px]:grid-cols-[84px_1fr] max-[900px]:grid-cols-1 max-[900px]:gap-0 max-[900px]:p-0">
          <Sidebar />

          <div className="flex min-w-0 flex-col overflow-hidden">
            {/* Estado do workspace: suspenso troca o conteúdo pela tela de bloqueio (e tira o topo, que chama a
                API do workspace); arquivado ganha a faixa "somente consulta". Ver components/workspace-state. */}
            <WorkspaceStateTop>{!detailOwnsTop && <Header title={title} />}</WorkspaceStateTop>

            <main ref={mainRef} className="w-full flex-1 overflow-y-auto px-2 pb-10 pt-4 max-[900px]:px-5 max-[900px]:pb-32">
              <PlatformInviteCard />
              <InvitesBanner />
              <WorkspaceStateContent>
                <Outlet />
              </WorkspaceStateContent>
            </main>
          </div>
        </div>
        <MobileNav />
      </TeamChatProvider>
    </WorkspaceProvider>
  );
}
