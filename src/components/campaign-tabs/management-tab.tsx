import { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { SocialHandle } from "@/components/social-handle";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  MeasuringStrategy,
} from "@dnd-kit/core";
import type {
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/text-area";
import type { CampaignManagementParticipant } from "@/shared/services/campaign-management";
import { boardColumnOf, mapUserStatusToKanbanColumn } from "./management-status-map";
import { I } from "@/components/prototype/ui";
import { isNegotiationColumn, sortByWait, waitSummary } from "./kanban/negotiation-wait";
import {
  DragOverlayCard,
  SortableInfluencerCard,
  idleDaysOf,
  type CardHandlers,
} from "./kanban/influencer-card";
import { InfluencerProfileDrawer } from "@/components/influencer-profile/profile-drawer";
import { ManagementPanel } from "./kanban/management-panel";
import {
  ENGAGEMENT_PRESETS,
  FOLLOWER_PRESETS,
  NO_ADVANCED,
  SINCE_PRESETS,
  advancedCount,
  formatCompact,
  matchesAdvanced,
  parseCompact,
  type AdvancedFilters,
} from "./kanban/board-filters";
import { ManagementSummary } from "./kanban/management-summary";
import { nextPanelId, revealDelta } from "./kanban/panel-nav";
import "@/styles/management-board.css";
import "@/styles/kanban-reject-zone.css";
import {
  ACTION_TARGET,
  BOARD_LABEL,
  COLUMN_LABEL,
  isHotBoardColumn,
  LATE_AFTER_DAYS,
  LATE_COLUMNS,
  NEEDME,
  STAGES,
  STAGE_SHORT,
  stageOf,
  type FlowId,
  type StageKey,
} from "./campaign-flow";
import {
  getVisibleKanbanColumns,
  idToString,
  participantToExtended,
  type ExtendedInfluencer,
  type KanbanColumn,
  type StatusHistory,
} from "./management-kanban-config";
import {
  validateStatusTransition,
  validateUserStatusTransition,
  getTransitionNote,
  resolveDropColumnId,
  REJECT_ZONE_ID,
  canDropOnRejectZone,
} from "./management-status-transitions";
import { useUpdateInfluencerStatus } from "@/hooks/use-campaign-influencers";
import { openChatDrawer } from "@/components/chat-drawer";
import { useNiches } from "@/hooks/use-niches";
import { resolveNicheDisplayName } from "@/shared/utils/niche-display";
import { getNetworkLabel } from "@/shared/constants/network-labels";
import { reconcileSelectedById } from "./shared/reconcile-selected";
import { PriceNegotiationSection } from "./shared/price-negotiation-section";
import { isContentColumn } from "./shared/content-panel-actions";
import { isShipmentColumn } from "./shared/shipment-panel-actions";
import { isScriptColumn } from "./shared/script-panel-actions";
import { isSelectionColumn } from "./shared/selection-panel-actions";
import type { CampaignPhaseForCost } from "./shared/prices-utils";
import { useCampaignReadOnly, useCampaignTabId } from "./read-only-context";

/** Ancestral que rola a página (o conteúdo do app rola num contêiner próprio); `null` = a janela. */
function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** Folga (px) entre a borda do quadro e a coluna revelada. */
const BOARD_PAD = 8;

interface ManagementTabProps {
  participants: CampaignManagementParticipant[];
  isLoading?: boolean;
  error?: unknown;
  openChatInfluencerId?: string;
  /** Chamado após tentar abrir o chat (sucesso ou usuário não encontrado). */
  onOpenChatConsumed?: () => void;
  /**
   * Modalidade de pagamento da campanha (`payment_method` do backend).
   * Usado para ocultar colunas de envio em modalidades que não são permuta.
   */
  paymentType?: string | null;
  /** Pedido da visão geral: rolar até a etapa e filtrar. */
  focus?: { stage: StageKey; filter: "me" | "all"; nonce: number };
  /** Abre a tela de trabalho correspondente à ação do card. */
  onOpenFlow?: (target: FlowId | "contracts") => void;
  /** Progresso geral (0–100) e fases, para o resumo lateral. */
  progress?: number;
  phases?: Array<{ contentSubmissionDeadline?: string; postDate: string }>;
  /** Fases com formatos/preços, para calcular o custo de aprovação no painel. */
  phasesWithFormats?: ReadonlyArray<CampaignPhaseForCost>;
  /** Criador vindo de notificação/link: abre o painel lateral dele. */
  focusCampaignUserId?: string | null;
  onFocusUserConsumed?: () => void;
  /** Conteúdo vindo de notificação: aparece primeiro no painel do criador. */
  highlightContentId?: string | null;
  onHighlightContentConsumed?: () => void;
}

// StatusHistory, ExtendedInfluencer, kanbanColumns, idToString e participantToExtended
// foram extraídos para management-kanban-config.ts

/**
 * Zona de recusa: aparece durante o arrasto de um cartão que pode ser recusado. Soltar nela abre a recusa (com o motivo
 * obrigatório), em vez de ter de levar o cartão até a coluna Recusados, na última etapa do quadro.
 */
function RejectDropZone() {
  const { setNodeRef, isOver } = useDroppable({ id: REJECT_ZONE_ID });
  return (
    <div ref={setNodeRef} className={`kreject${isOver ? " over" : ""}`} role="region" aria-label="Zona para recusar o criador">
      <I n="ban" />
      <b>{isOver ? "Solte para recusar" : "Arraste aqui para recusar"}</b>
    </div>
  );
}

// Componente de Coluna do Kanban (`.kcol`)
function KanbanColumn({
  column,
  influencers,
  influencerIds,
  getCurrentStatus,
  selectedId,
  movingId,
  dropState,
  hiddenCount,
  handlers,
}: {
  column: KanbanColumn;
  influencers: ExtendedInfluencer[];
  influencerIds: string[];
  getCurrentStatus: (inf: ExtendedInfluencer) => string;
  selectedId: string | null;
  movingId: string | null;
  /** Durante o arrasto: `ok` = o cartão pode ser solto aqui, `no` = movimento não permitido. */
  dropState?: "ok" | "no";
  /** Quantos criadores desta coluna os filtros escondem (some do quadro, não fica esmaecido). */
  hiddenCount: number;
  handlers: CardHandlers;
  /** Coluna vazia fora do arrasto: vira uma faixa fina (nome + 0). Ao arrastar um cartão ela se expande para receber. */
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const title = BOARD_LABEL[column.id] ?? COLUMN_LABEL[column.id] ?? column.label;
  // Quem tem a vez: Roteiro/Revisão chamam atenção quando há criador ajustando (status secundário dentro da coluna).
  const hot = isHotBoardColumn(column.id, influencers.map((inf) => getCurrentStatus(inf)));
  // Negociação de valor: quantos esperam há 7 dias ou mais (a lista já vem do mais antigo para o mais novo).
  const waits = isNegotiationColumn(column.id) && influencers.length > 0 ? waitSummary(influencers) : null;

  return (
    <section
      ref={setNodeRef}
      data-col={column.id}
      aria-label={`${title}: ${influencers.length}`}
      className={`kcol ${hot ? "hot" : ""} ${isOver ? "over" : ""} ${dropState ? `drop-${dropState}` : ""}`}
    >
      <header>
        <h4>{title}</h4>
        <span className={influencers.length === 0 ? "zero" : ""}>{influencers.length}</span>
      </header>
      {waits ? (
        <p className="kcol-wait" data-over={waits.overdue > 0 ? "true" : undefined}>
          {waits.total} esperando
          {waits.overdue > 0 ? <b> · {waits.overdue} há mais de 7 dias</b> : null}
        </p>
      ) : null}
      <SortableContext items={influencerIds} strategy={verticalListSortingStrategy}>
        <div className="kl">
          {influencers.map((influencer) => (
            <SortableInfluencerCard
              key={influencer.id}
              influencer={influencer}
              column={getCurrentStatus(influencer)}
              dim={false}
              selected={selectedId === idToString(influencer.id)}
              moving={movingId === idToString(influencer.id)}
              handlers={handlers}
            />
          ))}
          {influencers.length === 0 && (
            <div className={`kz ${dropState ?? ""}`}>
              {dropState === "ok"
                ? "Solte aqui"
                : dropState === "no"
                  ? "Movimento não permitido"
                  : hiddenCount > 0
                    ? "Nenhum criador com esses filtros"
                    : "Nenhum criador nesta etapa"}
            </div>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

export function ManagementTab({
  participants,
  isLoading = false,
  error = null,
  openChatInfluencerId,
  onOpenChatConsumed,
  paymentType,
  focus,
  onOpenFlow,
  progress = 0,
  phases = [],
  phasesWithFormats = [],
  focusCampaignUserId = null,
  onFocusUserConsumed,
  highlightContentId = null,
  onHighlightContentConsumed,
}: ManagementTabProps) {
  const [panelHighlight, setPanelHighlight] = useState<string | null>(null);
  // Colunas aplicáveis: campanhas que não são permuta omitem etapas de envio,
  // MAS qualquer coluna com participante é re-incluída para nenhum card sumir.
  const kanbanColumns = useMemo(
    () => getVisibleKanbanColumns(paymentType, participants),
    [paymentType, participants],
  );
  const campaignId = useCampaignTabId();
  // Só leitura (franquia): sem arrastar, sem zona de recusa, sem chat, sem mudar status e sem as ações do painel.
  const { readOnly } = useCampaignReadOnly();
  const navigate = useNavigate();
  const { data: niches = [] } = useNiches({ enabled: !readOnly });
  const [influencersState, setInfluencersState] = useState<
    ExtendedInfluencer[]
  >([]);
  const [selectedInfluencer, setSelectedInfluencer] =
    useState<ExtendedInfluencer | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const openChatHandledKeyRef = useRef<string | null>(null);

  /** Abre a gaveta de mensagens do topo já na conversa deste criador. */
  const openChat = (inf: ExtendedInfluencer) => {
    if (readOnly) return;
    if (inf.user_id == null || String(inf.user_id).trim() === "") {
      toast.error("Este criador ainda não tem conversa disponível.");
      return;
    }
    openChatDrawer({
      campaignId: String(campaignId),
      influencerId: String(inf.user_id),
      name: inf.name,
      avatar: inf.avatar || undefined,
    });
  };

  // Abrir chat automaticamente quando openChatInfluencerId for fornecido (vindo de notificação)
  useEffect(() => {
    openChatHandledKeyRef.current = null;
  }, [openChatInfluencerId]);

  useEffect(() => {
    if (!openChatInfluencerId || readOnly) return;
    if (openChatHandledKeyRef.current === openChatInfluencerId) return;
    if (isLoading) return;

    const finish = () => {
      openChatHandledKeyRef.current = openChatInfluencerId;
      onOpenChatConsumed?.();
    };

    if (influencersState.length === 0) {
      // Corrida de efeitos (#3): quando os dados chegam, `isLoading` vira false
      // e `participants` popula, mas `influencersState` (sincronizado por outro
      // effect) ainda pode estar vazio neste render. Só consumimos o deep-link
      // quando NÃO há participantes de verdade; caso contrário aguardamos o
      // próximo render (o effect re-roda quando `influencersState` popular),
      // senão o chat nunca abria sozinho e exigia um segundo clique manual.
      if (!participants || participants.length === 0) {
        finish();
      }
      return;
    }

    const influencerIdStr = String(openChatInfluencerId);
    const influencerIdNum = parseInt(influencerIdStr, 10);

    let influencerToOpen: ExtendedInfluencer | undefined;

    if (!Number.isNaN(influencerIdNum)) {
      influencerToOpen = influencersState.find((inf) => {
        if (inf.user_id == null || String(inf.user_id).trim() === "")
          return false;
        const uid =
          typeof inf.user_id === "string"
            ? parseInt(inf.user_id, 10)
            : Number(inf.user_id);
        return uid === influencerIdNum;
      });
      if (!influencerToOpen) {
        influencerToOpen = influencersState.find((inf) => {
          const infId =
            typeof inf.id === "string" ? parseInt(inf.id, 10) : Number(inf.id);
          return (
            infId === influencerIdNum || String(inf.id) === influencerIdStr
          );
        });
      }
    } else {
      influencerToOpen = influencersState.find(
        (inf) => String(inf.id) === influencerIdStr,
      );
    }

    if (influencerToOpen) {
      openChat(influencerToOpen);
    }
    finish();
  }, [openChatInfluencerId, influencersState, participants, isLoading, onOpenChatConsumed]);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectFeedback, setRejectFeedback] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [flt, setFlt] = useState<"all" | "me" | "late" | "ext">("all");
  const [fpopOpen, setFpopOpen] = useState(false);
  const [q, setQ] = useState("");
  const [net, setNet] = useState<string>("all");
  // Filtros de perfil: seguidores (mín./máx.), engajamento, nicho e data de inscrição.
  const [adv, setAdv] = useState<AdvancedFilters>(NO_ADVANCED);
  const [folMinTxt, setFolMinTxt] = useState("");
  const [folMaxTxt, setFolMaxTxt] = useState("");
  const [movingId, setMovingId] = useState<string | null>(null);
  const [panelId, setPanelId] = useState<string | null>(null);
  // Perfil completo: abre como gaveta SOBRE o quadro (fundo desfocado), sem sair do Gerenciamento.
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  // Anterior/próximo e deep-links rolam o quadro até o cartão; o clique no cartão não precisa (ele já está à vista).
  const scrollToCardRef = useRef(false);
  const [stage, setStage] = useState<StageKey>("sel");
  const kbxRef = useRef<HTMLDivElement>(null);
  const kbwRef = useRef<HTMLDivElement>(null);
  const jumpsRef = useRef<HTMLDivElement>(null);
  // Durante a rolagem suave de um clique em etapa, a rolagem não pode "adivinhar" a etapa (a bolha pularia por todas as do meio).
  const jumpLockRef = useRef(0);
  const [jumpInd, setJumpInd] = useState<{ x: number; w: number } | null>(null);
  // Topo do quadro medido ANTES de abrir/fechar o painel, para o quadro não "pular" sob o cursor.
  const anchorTopRef = useRef<number | null>(null);
  const captureBoardTop = () => {
    anchorTopRef.current = kbwRef.current?.getBoundingClientRect().top ?? null;
  };
  const fpopRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // A lupa abre o campo de busca A PARTIR DELA: ele cresce para a esquerda (por cima das setas) e para um pouco antes da última
  // etapa ("Recusados"), sem tocar nas etapas. A largura do botão Filtros e o espaço livre são medidos ao abrir e ao redimensionar.
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterBtnW, setFilterBtnW] = useState(104);
  const [searchW, setSearchW] = useState(280);
  const measureSearch = () => {
    const wrap = fpopRef.current;
    if (!wrap) return;
    const fw = wrap.querySelector<HTMLElement>(".fpop")?.getBoundingClientRect().width;
    if (fw) setFilterBtnW(Math.round(fw));
    const lupa = wrap.querySelector<HTMLElement>(".kbt-search")?.getBoundingClientRect();
    const jumps = jumpsRef.current?.getBoundingClientRect();
    if (lupa && jumps) setSearchW(Math.max(180, Math.round(lupa.right - jumps.right - 12)));
  };
  useEffect(() => {
    if (!searchOpen) return;
    window.addEventListener("resize", measureSearch);
    return () => window.removeEventListener("resize", measureSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen]);
  const openSearch = () => {
    measureSearch();
    setFpopOpen(false);
    setSearchOpen(true);
    window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 220);
  };
  const closeSearch = () => {
    setSearchOpen(false);
    searchRef.current?.blur();
  };

  useEffect(() => {
    if (!fpopOpen) return;
    const onDown = (e: MouseEvent) => {
      if (fpopRef.current && !fpopRef.current.contains(e.target as Node)) {
        setFpopOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFpopOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [fpopOpen]);

  const jumpStage = (k: StageKey) => {
    const x = kbxRef.current;
    const g = x?.querySelector<HTMLElement>(`[data-grp="${k}"]`);
    if (!x || !g) return;
    setStage(k);
    jumpLockRef.current = Date.now() + 900;
    x.scrollTo({ left: g.offsetLeft - x.offsetLeft - 4, behavior: "smooth" });
  };

  // Pedido vindo da visão geral ("Revisar roteiros", "Curar"…).
  useEffect(() => {
    if (!focus) return;
    setFlt(focus.filter);
    setPanelId(null);
    const t = window.setTimeout(() => jumpStage(focus.stage), 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  // Vindo de notificação/link: abre o painel lateral do criador.
  useEffect(() => {
    if (!focusCampaignUserId || influencersState.length === 0) return;
    const match = influencersState.find(
      (i) =>
        idToString(i.id) === focusCampaignUserId ||
        String(i.user_id ?? "") === focusCampaignUserId,
    );
    if (match) {
      setPanelId(idToString(match.id));
      const st = stageOf(getCurrentStatus(match));
      if (st) setStage(st[0]);
    }
    if (highlightContentId) {
      setPanelHighlight(highlightContentId);
      onHighlightContentConsumed?.();
    }
    onFocusUserConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusCampaignUserId, influencersState]);

  // Hooks para mutations
  const { mutate: mutateStatus, isPending: isUpdatingStatus } =
    useUpdateInfluencerStatus(campaignId);
  // Em só leitura nenhuma mudança de status chega à API (a mutation nunca é disparada).
  const updateStatus: typeof mutateStatus = (...args) => {
    if (readOnly) return;
    mutateStatus(...args);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor),
  );
  // Só leitura: o quadro não tem sensores, então nenhum cartão pode ser arrastado.
  const noSensors = useSensors();

  const isCampaignUser = (_id: string) => true;

  useEffect(() => {
    if (!participants?.length) {
      setInfluencersState([]);
      return;
    }
    setInfluencersState(participants.map(participantToExtended));
  }, [participants]);

  // Mantém o influenciador aberto no modal em sincronia com a lista recém-buscada.
  // Sem isso, ações que refetcham a lista (ex.: responder à negociação de preço)
  // não refletiam no modal — os valores só atualizavam ao fechar e reabrir, pois
  // `selectedInfluencer` era um snapshot congelado. Ver `reconcileSelectedById`.
  useEffect(() => {
    setSelectedInfluencer((prev) => reconcileSelectedById(prev, influencersState));
  }, [influencersState]);

  const extendedInfluencers = influencersState;

  const getCurrentStatus = (inf: ExtendedInfluencer): string => {
    // Priorizar o status direto do objeto (mais confiável e atualizado)
    if (inf.status) {
      const mappedStatus = mapUserStatusToKanbanColumn(inf.status);
      // `applications` é status real (ver resolveParticipantColumnId): não troca pelo histórico.
      if (
        inf.status === "applications" ||
        mappedStatus !== "applications" ||
        !inf.statusHistory ||
        inf.statusHistory.length === 0
      ) {
        return mappedStatus;
      }
    }

    // Se não houver status ou for "applications", verificar o statusHistory
    if (inf.statusHistory && inf.statusHistory.length > 0) {
      // Get the most recent status from history
      const sortedHistory = [...inf.statusHistory].sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
      return sortedHistory[0].status;
    }

    // Fallback final
    return "applications";
  };

  // `status` é o id de uma COLUNA do quadro: ela reúne os status que `boardColumnOf` manda para ela (o cartão segue com o seu
  // status; só aparece na coluna reunida). Nas negociações de valor o mais antigo fica no topo.
  const getInfluencersByStatus = (status: string) => {
    const inColumn = extendedInfluencers.filter((inf) => boardColumnOf(getCurrentStatus(inf)) === status);
    return isNegotiationColumn(status) ? sortByWait(inColumn) : inColumn;
  };

  const updateInfluencerStatus = (
    influencerId: string,
    newStatus: string,
    notes?: string,
  ) => {
    setInfluencersState((prev) =>
      prev.map((inf) => {
        if (inf.id === influencerId) {
          const newHistoryEntry: StatusHistory = {
            id: Date.now().toString(),
            status: newStatus,
            timestamp: new Date().toISOString(),
            notes,
          };
          return {
            ...inf,
            statusHistory: [...(inf.statusHistory || []), newHistoryEntry],
          };
        }
        return inf;
      }),
    );
  };

  const handleApprove = (
    influencer: ExtendedInfluencer,
    targetStatus: string,
  ) => {
    // Se o influenciador tiver apenas uma rede social, usar o network_id dela
    const networkId =
      influencer.social_networks && influencer.social_networks.length === 1
        ? typeof influencer.social_networks[0].id === "string"
          ? Number(influencer.social_networks[0].id)
          : influencer.social_networks[0].id
        : undefined;

    updateStatus(
      {
        influencer_id: idToString(influencer.id),
        status: targetStatus,
        feedback: "Aprovado pelo usuário",
        network_id: networkId,
      },
      {
        onSuccess: () => {
          updateInfluencerStatus(
            idToString(influencer.id),
            targetStatus,
            "Aprovado pelo usuário",
          );
          toast.success("Influenciador aprovado com sucesso!");
          setIsModalOpen(false);
          setSelectedInfluencer(null);
        },
        onError: (error: Error) => {
          toast.error(error?.message || "Erro ao aprovar influenciador");
        },
      },
    );
  };

  const handleReject = (influencer: ExtendedInfluencer, feedback: string) => {
    if (!feedback.trim()) {
      toast.error("Feedback é obrigatório ao recusar influenciador");
      return;
    }

    // Se o influenciador tiver apenas uma rede social, usar o network_id dela
    const networkId =
      influencer.social_networks && influencer.social_networks.length === 1
        ? typeof influencer.social_networks[0].id === "string"
          ? Number(influencer.social_networks[0].id)
          : influencer.social_networks[0].id
        : undefined;

    updateStatus(
      {
        influencer_id: idToString(influencer.id),
        status: "rejected",
        feedback,
        network_id: networkId,
      },
      {
        onSuccess: () => {
          updateInfluencerStatus(
            idToString(influencer.id),
            "rejected",
            feedback,
          );
          toast.success("Influenciador recusado");
          setIsRejectModalOpen(false);
          setRejectFeedback("");
          setIsModalOpen(false);
          setSelectedInfluencer(null);
        },
        onError: (error: Error) => {
          toast.error(error?.message || "Erro ao recusar influenciador");
        },
      },
    );
  };

  const getStatusLabel = (status: string) => {
    // Status fino (ex.: pre_selection_curation) tem rótulo próprio; a coluna do quadro dá o nome dos demais.
    const column = kanbanColumns.find((col) => col.id === status);
    return COLUMN_LABEL[status] ?? column?.label ?? status;
  };

  const getSocialNetworkIcon = (network?: string) => {
    const icons: { [key: string]: keyof typeof import("lucide-react").icons } =
    {
      instagram: "Instagram",
      youtube: "Youtube",
      tiktok: "Music",
      facebook: "Facebook",
      twitter: "Twitter",
    };
    return icons[network || ""] || "Share2";
  };

  const getSocialNetworkLabel = (network?: string) => getNetworkLabel(network, network || "N/A");

  const handleDragStart = (event: DragStartEvent) => {
    if (readOnly) return;
    setActiveId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    // Se está arrastando sobre uma coluna
    if (kanbanColumns.some((col) => col.id === overId)) {
      return;
    }

    // Se está arrastando sobre outro card
    const activeInfluencer = extendedInfluencers.find(
      (inf) => inf.id === activeId,
    );
    const overInfluencer = extendedInfluencers.find((inf) => inf.id === overId);

    if (!activeInfluencer || !overInfluencer) return;

    const activeStatus = getCurrentStatus(activeInfluencer);
    const overStatus = getCurrentStatus(overInfluencer);

    if (activeStatus !== overStatus) {
      // Não permite reordenar entre colunas diferentes via drag over
      return;
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over || readOnly) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    // Solto na zona de recusa: abre a recusa (motivo obrigatório) para esse criador.
    if (overId === REJECT_ZONE_ID) {
      const dragged = extendedInfluencers.find((inf) => inf.id === activeId);
      if (!dragged) return;
      if (!canDropOnRejectZone(getCurrentStatus(dragged))) {
        toast.error(`Não é possível recusar quem está em "${getStatusLabel(getCurrentStatus(dragged))}"`);
        return;
      }
      setSelectedInfluencer(dragged);
      setIsRejectModalOpen(true);
      return;
    }


    // Encontra o influenciador sendo arrastado
    const draggedInfluencer = extendedInfluencers.find(
      (inf) => inf.id === activeId,
    );
    if (!draggedInfluencer) return;

    // Verifica em que coluna foi solto: sobre o espaço da coluna ou sobre um cartão dela (a coluna com cartões cobrindo
    // a altura não tem área livre, e antes o movimento era ignorado: só dava para passar 2 por coluna).
    const targetColumnId = resolveDropColumnId(
      overId,
      kanbanColumns.map((col) => col.id),
      (cardId) => {
        const card = extendedInfluencers.find((inf) => inf.id === cardId);
        return card ? boardColumnOf(getCurrentStatus(card)) : undefined;
      },
    );
    const targetColumn = kanbanColumns.find((col) => col.id === targetColumnId);
    if (targetColumn) {
      const currentStatus = getCurrentStatus(draggedInfluencer);
      const targetStatus = targetColumn.id;
      // Solto na mesma coluna (sobre um cartão dela, ou com o cartão num status secundário que ela reúne): é só reordenar, não há
      // movimento nem erro. Ao soltar numa coluna que reúne vários status grava-se o status PRINCIPAL dela (o id da coluna).
      if (boardColumnOf(currentStatus) === targetStatus) return;


      // Verifica se é um usuário da campanha
      const isUser = isCampaignUser(idToString(draggedInfluencer.id));

      if (isUser) {
        // Para usuários da campanha, validar transição
        const canMove = validateUserStatusTransition(
          currentStatus,
          targetStatus,
        );

        if (!canMove) {
          toast.error(
            `Não é possível mover de "${getStatusLabel(currentStatus)}" para "${getStatusLabel(targetStatus)}"`,
          );
          return;
        }

        // Atualizar status do influenciador via API usando a rota correta
        const notes = getTransitionNote(currentStatus, targetStatus);
        // Se o influenciador tiver apenas uma rede social, usar o network_id dela
        const networkId =
          draggedInfluencer.social_networks &&
            draggedInfluencer.social_networks.length === 1
            ? typeof draggedInfluencer.social_networks[0].id === "string"
              ? Number(draggedInfluencer.social_networks[0].id)
              : draggedInfluencer.social_networks[0].id
            : undefined;

        setMovingId(idToString(draggedInfluencer.id));
        updateStatus(
          {
            influencer_id: idToString(draggedInfluencer.id),
            status: targetStatus,
            feedback: notes,
            network_id: networkId,
          },
          {
            onSettled: () => setMovingId(null),
            onSuccess: () => {
              updateInfluencerStatus(
                idToString(draggedInfluencer.id),
                targetStatus,
                notes,
              );
              toast.success(`Movido para "${getStatusLabel(targetStatus)}"`);
            },
            onError: (error: Error) => {
              toast.error(
                error?.message || "Erro ao atualizar status do usuário",
              );
            },
          },
        );
        return;
      }

      // Para influenciadores normais, usar validação e atualização existente
      const canMove = validateStatusTransition(currentStatus, targetStatus);

      if (!canMove) {
        toast.error(
          `Não é possível mover de "${getStatusLabel(currentStatus)}" para "${getStatusLabel(targetStatus)}"`,
        );
        return;
      }
      const apiStatus =
        targetStatus === "curation"
          ? "curation"
          : targetStatus === "pre_selection"
            ? "pre_selection"
            : targetStatus === "pre_selection_curation"
              ? "pre_selection_curation"
              : targetStatus === "approved"
                ? "approved"
                : targetStatus === "rejected"
                  ? "rejected"
                  : targetStatus === "applications"
                    ? "applications"
                    : targetStatus === "invited"
                      ? "invited"
                      : targetStatus === "contract_pending"
                        ? "contract_pending"
                        : targetStatus === "script_pending"
                          ? "script_pending"
                          : targetStatus === "content_pending"
                            ? "content_pending"
                            : targetStatus === "pending_approval"
                              ? "pending_approval"
                              : targetStatus === "in_correction"
                                ? "in_correction"
                                : targetStatus === "content_approved"
                                  ? "content_approved"
                                  : targetStatus === "payment_pending"
                                    ? "payment_pending"
                                    : targetStatus === "published"
                                      ? "published"
                                      : targetStatus;

      // Atualiza o status do influenciador via API
      const notes = getTransitionNote(currentStatus, targetStatus);
      // Se o influenciador tiver apenas uma rede social, usar o network_id dela
      const networkId =
        draggedInfluencer.social_networks &&
          draggedInfluencer.social_networks.length === 1
          ? typeof draggedInfluencer.social_networks[0].id === "string"
            ? Number(draggedInfluencer.social_networks[0].id)
            : draggedInfluencer.social_networks[0].id
          : undefined;

      updateStatus(
        {
          influencer_id: idToString(draggedInfluencer.id),
          status: apiStatus,
          feedback: notes,
          network_id: networkId,
        },
        {
          onSuccess: () => {
            updateInfluencerStatus(
              idToString(draggedInfluencer.id),
              targetStatus,
              notes,
            );
            toast.success("Status atualizado com sucesso!");
          },
          onError: (error: Error) => {
            toast.error(error?.message || "Erro ao atualizar status");
          },
        },
      );
      return;
    }

    // Se foi solto sobre outro card, verifica se pode reordenar
    const overInfluencer = extendedInfluencers.find((inf) => inf.id === overId);
    if (overInfluencer) {
      const activeStatus = getCurrentStatus(draggedInfluencer);
      const overStatus = getCurrentStatus(overInfluencer);

      if (activeStatus === overStatus) {
        // Permite reordenar dentro da mesma coluna (opcional)
        // Por enquanto, não fazemos nada, mas podemos implementar reordenação se necessário
      }
    }
  };

  // validateStatusTransition, validateUserStatusTransition e getTransitionNote
  // foram extraídos para management-status-transitions.ts

  const panelInfluencer =
    panelId != null
      ? (extendedInfluencers.find((i) => idToString(i.id) === panelId) ?? null)
      : null;

  // Ao desselecionar, a ilha do criador não some de uma vez: fica um instante "se recolhendo" e só então vira o resumo.
  const [exiting, setExiting] = useState<ExtendedInfluencer | null>(null);
  const lastPanelInfRef = useRef<ExtendedInfluencer | null>(null);
  useEffect(() => {
    if (panelInfluencer) lastPanelInfRef.current = panelInfluencer;
  });
  // Derivado no próprio render (não em efeito): senão o resumo aparece por um quadro antes da ilha começar a se recolher.
  const [prevPanelId, setPrevPanelId] = useState(panelId);
  if (panelId !== prevPanelId) {
    setPrevPanelId(panelId);
    setExiting(panelId == null ? lastPanelInfRef.current : null);
  }
  useEffect(() => {
    if (!exiting) return;
    const t = window.setTimeout(() => setExiting(null), 440);
    return () => window.clearTimeout(t);
  }, [exiting]);
  const shownInfluencer = panelInfluencer ?? exiting;

  const isLateInf = (inf: ExtendedInfluencer) =>
    LATE_COLUMNS.includes(getCurrentStatus(inf)) &&
    (idleDaysOf(inf) ?? 0) >= LATE_AFTER_DAYS;
  const normalized = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const matchesQuery = (inf: ExtendedInfluencer) => {
    const t = normalized(q.trim().replace(/^@/, ""));
    return !t || normalized(inf.name).includes(t) || normalized(inf.username ?? "").includes(t);
  };
  const networkOf = (inf: ExtendedInfluencer) =>
    new Set(
      [inf.socialNetwork, ...(inf.social_networks ?? []).map((n) => n.type)]
        .filter(Boolean)
        .map((t) => getNetworkLabel(t as string, t as string)),
    );
  const matchesNetwork = (inf: ExtendedInfluencer) => net === "all" || networkOf(inf).has(net);
  const passes = (inf: ExtendedInfluencer, f: typeof flt) =>
    matchesQuery(inf) &&
    matchesNetwork(inf) &&
    matchesAdvanced(inf, adv, net) &&
    (f === "all" ||
      (f === "me" && NEEDME.includes(getCurrentStatus(inf))) ||
      (f === "late" && isLateInf(inf)) ||
      (f === "ext" && !!inf.isExternal));
  const isDimmed = (inf: ExtendedInfluencer) => !passes(inf, flt);
  const nfl = (f: typeof flt) =>
    extendedInfluencers.filter((i) => passes(i, f)).length;
  const networksInUse = Array.from(
    new Set(extendedInfluencers.flatMap((i) => [...networkOf(i)])),
  ).sort();
  const nichesInUse = Array.from(
    new Set(extendedInfluencers.map((i) => i.nicheName).filter((n): n is string => !!n)),
  ).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const activeFilters = (flt !== "all" ? 1 : 0) + (net !== "all" ? 1 : 0) + advancedCount(adv);
  const clearFilters = () => {
    setFlt("all");
    setNet("all");
    setAdv(NO_ADVANCED);
    setFolMinTxt("");
    setFolMaxTxt("");
  };
  const setFolMin = (v: number | null) => {
    setAdv((a) => ({ ...a, folMin: v }));
    setFolMinTxt(v == null ? "" : formatCompact(v));
  };

  const FLT: Array<[typeof flt, string, string]> = [
    ["all", "Todos", "Todos"],
    ["me", "Precisa da minha ação", "Minha ação"],
    ["late", "Atrasados", "Atrasados"],
    ["ext", "Externos", "Externos"],
  ];

  const visibleColumnIds = new Set(kanbanColumns.map((c) => c.id));
  const groups = STAGES.map(([k, , cols], n) => ({
    k,
    n,
    cols: cols.filter((c) => visibleColumnIds.has(c)),
  })).filter((g) => g.cols.length > 0);
  const columnById = new Map(kanbanColumns.map((c) => [c.id, c]));

  const handleCardAction = (inf: ExtendedInfluencer, column: string) => {
    if (readOnly) return;
    // Etapa Seleção: a ação acontece no painel lateral do card.
    if (isSelectionColumn(column) || isScriptColumn(column) || isShipmentColumn(column) || isContentColumn(column)) {
      setPanelId(idToString(inf.id));
      return;
    }
    const target = ACTION_TARGET[column];
    if (target && onOpenFlow) onOpenFlow(target);
    else {
      setSelectedInfluencer(inf);
      setIsModalOpen(true);
    }
  };

  const openProfile = (inf: ExtendedInfluencer) => {
    if (readOnly) return;
    const userId =
      inf.user_id != null && String(inf.user_id).trim() !== ""
        ? String(inf.user_id)
        : null;
    if (!userId) {
      toast.error("Não foi possível abrir o perfil: usuário sem user_id.");
      return;
    }
    setProfileUserId(userId);
  };

  const attention = [
    { n: extendedInfluencers.filter((i) => getCurrentStatus(i) === "script_pending").length, label: "Roteiros para aprovar", stage: "rot" as StageKey },
    { n: extendedInfluencers.filter((i) => getCurrentStatus(i) === "pending_approval").length, label: "Conteúdos para aprovar", stage: "cont" as StageKey },
    { n: extendedInfluencers.filter((i) => getCurrentStatus(i) === "price_countered").length, label: "Contraproposta", stage: "con" as StageKey },
    { n: extendedInfluencers.filter((i) => getCurrentStatus(i) === "payment_pending").length, label: "Pagamento para liberar", stage: "pag" as StageKey },
    { n: extendedInfluencers.filter((i) => ["curation", "pre_selection_curation"].includes(getCurrentStatus(i))).length, label: "Para curar", stage: "sel" as StageKey },
    { n: extendedInfluencers.filter((i) => getCurrentStatus(i) === "awaiting_shipment").length, label: "Produto para enviar", stage: "env" as StageKey },
    { n: extendedInfluencers.filter((i) => getCurrentStatus(i) === "applications").length, label: "Inscrições novas", stage: "sel" as StageKey },
  ].filter((a) => a.n > 0);
  const attentionTotal = attention.reduce((acc, a) => acc + a.n, 0);
  const lateList = extendedInfluencers.filter(isLateInf);

  const fmtShort = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const deadlines = [
    ["Conteúdos", fmtShort(phases[0]?.contentSubmissionDeadline)],
    ["Publicação", fmtShort(phases[phases.length - 1]?.postDate)],
  ].filter((x): x is [string, Date] => x[1] != null);
  const inDays = (d: Date) => {
    const n = Math.round((d.getTime() - Date.now()) / 86_400_000);
    return n === 0 ? "hoje" : n > 0 ? `em ${n} ${n === 1 ? "dia" : "dias"}` : `há ${-n} ${n === -1 ? "dia" : "dias"}`;
  };

  // Ordem do quadro (etapa por etapa, coluna por coluna); com filtro ativo, anterior/próximo só passam pelos que aparecem.
  const navIds = groups
    .flatMap((g) => g.cols.flatMap((colId) => getInfluencersByStatus(colId)))
    .filter((inf) => !isDimmed(inf) || idToString(inf.id) === panelId)
    .map((inf) => idToString(inf.id));
  const selectFromPanel = (id: string) => {
    scrollToCardRef.current = true;
    setPanelId(id);
  };
  // Mostra o cartão aberto SEM deixar a coluna cortada: ajusta só a rolagem horizontal do quadro até a coluna caber
  // inteira (com folga) e deixa o cartão à vista dentro da coluna. Só roda em anterior/próximo e deep-links.
  useEffect(() => {
    if (panelId == null || !scrollToCardRef.current) return;
    scrollToCardRef.current = false;
    const board = kbxRef.current;
    const card = board?.querySelector<HTMLElement>(`[data-inf="${CSS.escape(panelId)}"]`);
    const col = card?.closest<HTMLElement>(".kcol");
    if (!board || !card || !col) return;
    const delta = revealDelta(col.getBoundingClientRect(), board.getBoundingClientRect(), BOARD_PAD);
    if (delta !== 0) board.scrollBy?.({ left: delta, behavior: "smooth" });
    const list = card.closest<HTMLElement>(".kl");
    if (list) {
      const c = card.getBoundingClientRect();
      const l = list.getBoundingClientRect();
      if (c.top < l.top) list.scrollBy?.({ top: c.top - l.top - 8 });
      else if (c.bottom > l.bottom) list.scrollBy?.({ top: c.bottom - l.bottom + 8 });
    }
  }, [panelId]);

  // Abrir ou fechar o painel muda a altura acima do quadro: compensa a rolagem para o quadro (e o cartão clicado) ficarem
  // exatamente onde estavam na tela.
  const panelOpen = panelId != null;
  useLayoutEffect(() => {
    const before = anchorTopRef.current;
    anchorTopRef.current = null;
    const board = kbwRef.current;
    if (before == null || !board) return;
    const delta = board.getBoundingClientRect().top - before;
    if (Math.abs(delta) < 1) return;
    const sp = scrollParentOf(board);
    if (sp) sp.scrollTop += delta;
    else window.scrollBy(0, delta);
  }, [panelOpen]);

  // A bolha branca do "dock" de etapas desliza até a etapa ativa (mede o botão ativo; refaz ao redimensionar).
  useLayoutEffect(() => {
    const measure = () => {
      const el = jumpsRef.current?.querySelector<HTMLElement>("button.on");
      setJumpInd((cur) => {
        const next = el ? { x: el.offsetLeft, w: el.offsetWidth } : null;
        return cur && next && cur.x === next.x && cur.w === next.w ? cur : next;
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [stage, groups.length]);

  /** Setas do quadro: rolam quase uma tela, parando no começo de uma coluna. */
  const scrollBoard = (dir: -1 | 1) => {
    const board = kbxRef.current;
    if (!board) return;
    board.scrollBy?.({ left: dir * Math.round(board.clientWidth * 0.8), behavior: "smooth" });
  };

  const draggedInf = activeId
    ? extendedInfluencers.find((inf) => idToString(inf.id) === activeId)
    : undefined;
  const dropStateFor = (colId: string): "ok" | "no" | undefined => {
    if (!draggedInf) return undefined;
    const from = getCurrentStatus(draggedInf);
    // Já está nesta coluna (inclusive num status secundário que ela reúne): não há movimento.
    if (boardColumnOf(from) === colId) return undefined;
    return validateUserStatusTransition(from, colId) ? "ok" : "no";
  };

  const cardHandlers: CardHandlers = {
    onSelect: (inf) => {
      captureBoardTop();
      setPanelId((cur) => nextPanelId(cur, idToString(inf.id)));
    },
    onAction: handleCardAction,
    onChat: openChat,
    onProfile: openProfile,
    onReject: (inf) => {
      if (readOnly) return;
      setSelectedInfluencer(inf);
      setIsRejectModalOpen(true);
    },
  };

  // Resumo dos filtros ligados (cada um vira uma etiqueta que se remove com um clique) e o resultado atual.
  const filterTags: Array<{ key: string; label: string; clear: () => void }> = [];
  if (flt !== "all") {
    filterTags.push({ key: "flt", label: FLT.find(([k]) => k === flt)?.[1] ?? "", clear: () => setFlt("all") });
  }
  if (net !== "all") filterTags.push({ key: "net", label: net, clear: () => setNet("all") });
  if (adv.folMin != null || adv.folMax != null) {
    const label =
      adv.folMin != null && adv.folMax != null
        ? `${formatCompact(adv.folMin)} – ${formatCompact(adv.folMax)} seguidores`
        : adv.folMin != null
          ? `Acima de ${formatCompact(adv.folMin)} seguidores`
          : `Até ${formatCompact(adv.folMax as number)} seguidores`;
    filterTags.push({
      key: "fol",
      label,
      clear: () => {
        setAdv((a) => ({ ...a, folMin: null, folMax: null }));
        setFolMinTxt("");
        setFolMaxTxt("");
      },
    });
  }
  if (adv.engMin != null) {
    filterTags.push({ key: "eng", label: `Engajamento ≥ ${adv.engMin}%`, clear: () => setAdv((a) => ({ ...a, engMin: null })) });
  }
  if (adv.niche != null) filterTags.push({ key: "niche", label: adv.niche, clear: () => setAdv((a) => ({ ...a, niche: null })) });
  if (adv.sinceDays != null) {
    filterTags.push({
      key: "since",
      label: adv.sinceDays === 1 ? "Inscritos hoje" : `Inscritos nos últimos ${adv.sinceDays} dias`,
      clear: () => setAdv((a) => ({ ...a, sinceDays: null })),
    });
  }
  const filteredCount = extendedInfluencers.filter((i) => passes(i, flt)).length;

  // Etapas, setas e filtros moram dentro da própria ilha (um só elemento no topo do quadro).
  const stageBar = (
              <div className="isl-dockwrap" ref={fpopRef}>
                <div className="kbt isl-dock" style={{ ["--fw" as string]: `${filterBtnW}px`, ["--sxw" as string]: `${searchW}px` }}>
                  <div className="jumps" ref={jumpsRef}>
                    {jumpInd ? (
                      <i
                        className="jmp-ind"
                        aria-hidden
                        style={{ width: jumpInd.w, transform: `translateX(${jumpInd.x}px)` }}
                      />
                    ) : null}
                    {groups.map((g) => (
                      <button
                        key={g.k}
                        type="button"
                        className={stage === g.k ? "on" : ""}
                        onClick={() => jumpStage(g.k)}
                      >
                        {STAGE_SHORT[g.k]}
                      </button>
                    ))}
                  </div>
                  <div className="kbt-r">
                  <div className="kbt-arr" role="group" aria-label="Rolar o quadro">
                    <button type="button" className="round" aria-label="Rolar o quadro para a esquerda" onClick={() => scrollBoard(-1)}>
                      <I n="chevl" cls="sm" />
                    </button>
                    <button type="button" className="round" aria-label="Rolar o quadro para a direita" onClick={() => scrollBoard(1)}>
                      <I n="chev" cls="sm" />
                    </button>
                  </div>
                  <button
                    type="button"
                    className={`kbt-search${q.trim() ? " act" : ""}`}
                    aria-label={q.trim() ? "Busca ativa" : "Buscar criador"}
                    aria-expanded={searchOpen}
                    aria-controls="isl-sx"
                    title="Buscar criador"
                    onClick={openSearch}
                  >
                    <I n="search" cls="sm" />
                  </button>
                  <div className={`pop fpop ${fpopOpen ? "open" : ""}`}>
                    <button
                      type="button"
                      className={`fbtn ${activeFilters > 0 ? "act" : ""}`}
                      aria-label={activeFilters > 0 ? `Filtros (${activeFilters} ativos)` : "Filtros"}
                      aria-expanded={fpopOpen}
                      aria-controls="isl-filt"
                      onClick={() => setFpopOpen((v) => !v)}
                    >
                      <I n="funnel" cls="sm" />
                      <span id="fpl">Filtros</span>
                      {activeFilters > 0 ? <em className="fcnt">{activeFilters}</em> : null}
                    </button>
                  </div>
                  </div>

                  <div id="isl-sx" className={`kbt-sx${searchOpen ? " open" : ""}`} role="search" inert={!searchOpen}>
                    <I n="search" cls="sm" />
                    <input
                      ref={searchRef}
                      type="search"
                      value={q}
                      placeholder="Nome ou @usuário"
                      aria-label="Buscar criador"
                      onChange={(e) => setQ(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setQ("");
                          closeSearch();
                        }
                      }}
                    />
                    {q.trim() ? (
                      <span className="kbt-sx-n" aria-live="polite">
                        {extendedInfluencers.filter((i) => passes(i, flt)).length} encontrados
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="kbt-sx-x"
                      aria-label={q ? "Limpar busca" : "Fechar busca"}
                      onClick={() => {
                        if (q) {
                          setQ("");
                          searchRef.current?.focus();
                        } else {
                          closeSearch();
                        }
                      }}
                    >
                      <I n="x" cls="sm" />
                    </button>
                  </div>
                </div>

                {/* Filtros: abrem DENTRO da ilha (ela cresce), em vez de um balão solto por cima do quadro. */}
                <div id="isl-filt" className={`isl-filt${fpopOpen ? " open" : ""}`} inert={!fpopOpen}>
                  <div className="isl-filt-i">
                    <div className="isl-filt-c" role="dialog" aria-label="Filtros do quadro">
                      <header className="fx-top">
                        <div className="fx-title">
                          <b>Filtros</b>
                          <span aria-live="polite">
                            {filteredCount} de {extendedInfluencers.length} criadores
                          </span>
                        </div>
                        {filterTags.length > 0 ? (
                          <ul className="fx-tags" aria-label="Filtros ativos">
                            {filterTags.map((t) => (
                              <li key={t.key}>
                                <button type="button" title="Clique para desativar" aria-label={`Desativar filtro: ${t.label}`} onClick={t.clear}>
                                  <span>{t.label}</span>
                                  <I n="x" cls="sm" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {activeFilters > 0 ? (
                          <button type="button" className="fx-clear" onClick={clearFilters}>
                            Limpar tudo
                          </button>
                        ) : null}
                      </header>

                      <div className="fx-groups">
                        <div className="fx-g" role="group" aria-label="Situação">
                          <div className="fx-gh"><i><I n="flag" cls="sm" /></i><small>Situação</small></div>
                          <div className="fx-chips">
                            {FLT.filter(([k]) => k !== "ext").map(([k, l]) => (
                              <button key={k} type="button" className={flt === k ? "on" : ""} aria-pressed={flt === k} onClick={() => setFlt(k)}>
                                {l}
                                <em>{nfl(k)}</em>
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="fx-g" role="group" aria-label="Origem">
                          <div className="fx-gh"><i><I n="seal" cls="sm" /></i><small>Origem</small></div>
                          <div className="fx-chips">
                            <button
                              type="button"
                              className={flt === "ext" ? "on" : ""}
                              aria-pressed={flt === "ext"}
                              onClick={() => setFlt(flt === "ext" ? "all" : "ext")}
                            >
                              Criadores externos
                              <em>{nfl("ext")}</em>
                            </button>
                          </div>
                        </div>
                        {networksInUse.length > 1 ? (
                          <div className="fx-g" role="group" aria-label="Rede social">
                            <div className="fx-gh"><i><I n="share" cls="sm" /></i><small>Rede social</small></div>
                            <div className="fx-chips">
                              {["all", ...networksInUse].map((n) => (
                                <button key={n} type="button" className={net === n ? "on" : ""} aria-pressed={net === n} onClick={() => setNet(n)}>
                                  {n === "all" ? "Todas" : n}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        <div className="fx-g" role="group" aria-label="Inscrição">
                          <div className="fx-gh"><i><I n="cal" cls="sm" /></i><small>Inscrição</small></div>
                          <div className="fx-chips fx-seg">
                            {SINCE_PRESETS.map(([d, l]) => (
                              <button
                                key={d}
                                type="button"
                                className={adv.sinceDays === d ? "on" : ""}
                                aria-pressed={adv.sinceDays === d}
                                onClick={() => setAdv((a) => ({ ...a, sinceDays: a.sinceDays === d ? null : d }))}
                              >
                                {l}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="fx-g" role="group" aria-label="Engajamento">
                          <div className="fx-gh"><i><I n="trend" cls="sm" /></i><small>Engajamento mínimo</small></div>
                          <div className="fx-chips fx-seg">
                            {ENGAGEMENT_PRESETS.map(([n, l]) => (
                              <button
                                key={n}
                                type="button"
                                className={adv.engMin === n ? "on" : ""}
                                aria-pressed={adv.engMin === n}
                                onClick={() => setAdv((a) => ({ ...a, engMin: a.engMin === n ? null : n }))}
                              >
                                {l}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="fx-g fx-wide" role="group" aria-label="Seguidores">
                          <div className="fx-gh"><i><I n="users" cls="sm" /></i><small>Seguidores{net !== "all" ? ` no ${net}` : ""}</small></div>
                          <div className="fx-row">
                            <div className="fx-chips fx-seg">
                              {FOLLOWER_PRESETS.map(([n, l]) => (
                                <button
                                  key={n}
                                  type="button"
                                  className={adv.folMin === n && adv.folMax == null ? "on" : ""}
                                  aria-pressed={adv.folMin === n && adv.folMax == null}
                                  onClick={() => {
                                    setFolMin(adv.folMin === n && adv.folMax == null ? null : n);
                                    setAdv((a) => ({ ...a, folMax: null }));
                                    setFolMaxTxt("");
                                  }}
                                >
                                  {l}
                                </button>
                              ))}
                            </div>
                            <span className="fx-range">
                              <label>
                                <small>De</small>
                                <input
                                  inputMode="text"
                                  aria-label="Seguidores mínimo"
                                  placeholder="20k"
                                  value={folMinTxt}
                                  onChange={(e) => {
                                    setFolMinTxt(e.target.value);
                                    setAdv((a) => ({ ...a, folMin: parseCompact(e.target.value) }));
                                  }}
                                />
                              </label>
                              <label>
                                <small>Até</small>
                                <input
                                  inputMode="text"
                                  aria-label="Seguidores máximo"
                                  placeholder="1m"
                                  value={folMaxTxt}
                                  onChange={(e) => {
                                    setFolMaxTxt(e.target.value);
                                    setAdv((a) => ({ ...a, folMax: parseCompact(e.target.value) }));
                                  }}
                                />
                              </label>
                            </span>
                          </div>
                        </div>
                        {nichesInUse.length > 0 ? (
                          <div className="fx-g fx-wide" role="group" aria-label="Nicho">
                            <div className="fx-gh"><i><I n="tag" cls="sm" /></i><small>Nicho</small></div>
                            <div className="fx-chips">
                              {nichesInUse.map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  className={adv.niche === n ? "on" : ""}
                                  aria-pressed={adv.niche === n}
                                  onClick={() => setAdv((a) => ({ ...a, niche: a.niche === n ? null : n }))}
                                >
                                  {n}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
  );

  return (
    <>
      <div className="flex flex-col gap-4">
        {error != null && (
          <div className="rounded-[22px] bg-danger-50 px-4 py-3 text-sm text-danger-900">
            {error instanceof Error
              ? error.message
              : "Não foi possível carregar o gerenciamento da campanha."}
          </div>
        )}

        <div className="pv">
          {isLoading ? (
            <div className="kbw">
              <div className="kbx">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="kcol sk" style={{ minHeight: 280 }} />
                ))}
              </div>
            </div>
          ) : (
            <div className="mg mgv">
              {shownInfluencer ? (
                <ManagementPanel
                  dock={stageBar}
                  closing={!panelInfluencer}
                  inf={shownInfluencer}
                  column={getCurrentStatus(shownInfluencer)}
                  late={isLateInf(shownInfluencer)}
                  idle={idleDaysOf(shownInfluencer)}
                  orderedIds={navIds}
                  onSelect={selectFromPanel}
                  onClose={() => {
                    captureBoardTop();
                    setPanelId(null);
                  }}
                  campaignId={campaignId}
                  paymentType={paymentType}
                  phasesWithFormats={phasesWithFormats}
                  highlightContentId={panelHighlight}
                  onChat={() => openChat(shownInfluencer)}
                  onProfile={() => openProfile(shownInfluencer)}
                  onStageAction={() => handleCardAction(shownInfluencer, getCurrentStatus(shownInfluencer))}
                  onReject={() => {
                    if (readOnly) return;
                    setSelectedInfluencer(shownInfluencer);
                    setIsRejectModalOpen(true);
                  }}
                  onReconsider={() => handleApprove(shownInfluencer, "applications")}
                />
              ) : (
                <ManagementSummary
                  dock={stageBar}
                  progress={progress}
                  attentionTotal={attentionTotal}
                  late={lateList}
                  deadlines={deadlines}
                  inDays={inDays}
                />
              )}
              <div className="kbw" ref={kbwRef}>
                <DndContext
                  sensors={readOnly ? noSensors : sensors}
                  collisionDetection={closestCorners}
                  // As colunas vazias se expandem ao começar o arrasto: as áreas de soltar mudam de lugar, então são medidas sempre.
                  measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
                  onDragStart={handleDragStart}
                  onDragOver={handleDragOver}
                  onDragEnd={handleDragEnd}
                >
                  <div
                    className="kbx"
                    ref={kbxRef}
                    onScroll={(e) => {
                      if (Date.now() < jumpLockRef.current) return;
                      const x = e.currentTarget;
                      let cur = groups[0]?.k;
                      x.querySelectorAll<HTMLElement>(".kg").forEach((g) => {
                        if (g.offsetLeft - x.offsetLeft - 40 <= x.scrollLeft) {
                          cur = g.dataset.grp as StageKey;
                        }
                      });
                      if (cur && cur !== stage) setStage(cur);
                    }}
                  >
                    {groups.map((g) => {
                      const tot = extendedInfluencers.filter(
                        (i) => g.cols.includes(boardColumnOf(getCurrentStatus(i))) && !isDimmed(i),
                      ).length;
                      return (
                        <div
                          key={g.k}
                          className={`kg ${g.k === "rec" ? "rec" : ""}`}
                          data-grp={g.k}
                          style={{ ["--n" as string]: g.cols.length }}
                        >
                          <div className="kgh">
                            <span>{g.k === "rec" ? "" : g.n + 1}</span>
                            <b>{STAGE_SHORT[g.k]}</b>
                            <em>{tot}</em>
                          </div>
                          <div className="kgc">
                            {g.cols.map((colId) => {
                              const column = columnById.get(colId)!;
                              const all = getInfluencersByStatus(colId);
                              // Com filtro ativo quem não passa SAI do quadro (o painel aberto na ilha não depende do quadro).
                              const list = all.filter((i) => !isDimmed(i));
                              return (
                                <KanbanColumn
                                  key={colId}
                                  column={column}
                                  influencers={list}
                                  influencerIds={list.map((i) => idToString(i.id))}
                                  getCurrentStatus={getCurrentStatus}
                                  selectedId={panelId}
                                  movingId={movingId}
                                  dropState={dropStateFor(colId)}
                                  hiddenCount={all.length - list.length}
                                  handlers={cardHandlers}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {!readOnly && activeId && draggedInf && canDropOnRejectZone(getCurrentStatus(draggedInf)) ? <RejectDropZone /> : null}
                  <DragOverlay>
                    {activeId && draggedInf ? (
                      <DragOverlayCard
                        influencer={draggedInf!}
                        column={getCurrentStatus(draggedInf!)}
                      />
                    ) : null}
                  </DragOverlay>
                </DndContext>
              </div>

            </div>
          )}
        </div>
      </div>

      {/* Modal do influenciador */}
      {!readOnly && isModalOpen && selectedInfluencer && (
        <Modal
          title={`${selectedInfluencer.name} - Detalhes`}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedInfluencer(null);
          }}
        >
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-4">
              <Avatar
                src={selectedInfluencer.avatar}
                alt={selectedInfluencer.name}
                size="2xl"
              />
              <div>
                <h3 className="text-xl font-semibold text-neutral-950">
                  {selectedInfluencer.name}
                </h3>
                <p className="text-neutral-600">
                  <SocialHandle
                    username={selectedInfluencer.username}
                    network={selectedInfluencer.socialNetwork ?? selectedInfluencer.social_networks?.[0]?.type}
                  />
                </p>
                {/* Mostrar todas as redes sociais */}
                {selectedInfluencer.social_networks &&
                  selectedInfluencer.social_networks.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    {selectedInfluencer.social_networks.map((network) => (
                      <Badge
                        key={network.id}
                        text={getSocialNetworkLabel(network.type)}
                        backgroundColor="bg-primary-50"
                        textColor="text-primary-900"
                      />
                    ))}
                  </div>
                ) : selectedInfluencer.socialNetwork ? (
                  <div className="flex items-center gap-2 mt-1">
                    <Icon
                      name={getSocialNetworkIcon(
                        selectedInfluencer.socialNetwork,
                      )}
                      color="#404040"
                      size={16}
                    />
                    <span className="text-sm text-neutral-600">
                      {getSocialNetworkLabel(selectedInfluencer.socialNetwork)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-neutral-600 mb-1">Seguidores</p>
                <p className="text-lg font-semibold text-neutral-950">
                  {selectedInfluencer.followers.toLocaleString("pt-BR")}
                </p>
              </div>
              <div>
                <p className="text-sm text-neutral-600 mb-1">Engajamento</p>
                <p className="text-lg font-semibold text-neutral-950">
                  {selectedInfluencer.engagement}%
                </p>
              </div>
              <div>
                <p className="text-sm text-neutral-600 mb-1">Nicho</p>
                <p className="text-lg font-semibold text-neutral-950">
                  {resolveNicheDisplayName(
                    selectedInfluencer.niche,
                    niches,
                    selectedInfluencer.nicheName,
                  ) ?? "-"}
                </p>
              </div>
              <div>
                <p className="text-sm text-neutral-600 mb-1">Status</p>
                <Badge
                  text={getStatusLabel(getCurrentStatus(selectedInfluencer))}
                  backgroundColor="bg-primary-50"
                  textColor="text-primary-900"
                />
              </div>
            </div>

            {/* Redes Sociais */}
            {selectedInfluencer.social_networks &&
              selectedInfluencer.social_networks.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-neutral-950 mb-3">
                    Redes Sociais Utilizadas
                  </p>
                  <div className="bg-neutral-50 rounded-2xl p-4">
                    <div className="flex flex-col gap-3">
                      {selectedInfluencer.social_networks.map((network) => (
                        <div
                          key={network.id}
                          className="flex items-center justify-between p-3 bg-white rounded-xl border border-neutral-200"
                        >
                          <div className="flex items-center gap-3">
                            <Icon
                              name={getSocialNetworkIcon(network.type)}
                              color="#404040"
                              size={20}
                            />
                            <div>
                              <p className="text-sm font-semibold text-neutral-950">
                                {getSocialNetworkLabel(network.type)}
                              </p>
                              {network.username && (
                                <p className="text-xs text-neutral-600">
                                  <SocialHandle username={network.username} network={network.type} />
                                </p>
                              )}
                              {network.name &&
                                network.name !== network.username && (
                                  <p className="text-xs text-neutral-600">
                                    {network.name}
                                  </p>
                                )}
                            </div>
                          </div>
                          {network.members !== undefined &&
                            network.members > 0 && (
                              <div className="text-right">
                                <p className="text-sm font-semibold text-neutral-950">
                                  {network.members.toLocaleString("pt-BR")}
                                </p>
                                <p className="text-xs text-neutral-600">
                                  seguidores
                                </p>
                              </div>
                            )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

            {/* Log Histórico Completo */}
            {selectedInfluencer.statusHistory &&
              selectedInfluencer.statusHistory.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-neutral-950 mb-3">
                    Log Histórico Completo
                  </p>
                  <div className="bg-neutral-50 rounded-2xl p-4 max-h-64 overflow-y-auto">
                    <div className="flex flex-col gap-3">
                      {selectedInfluencer.statusHistory
                        .sort(
                          (a, b) =>
                            new Date(b.timestamp).getTime() -
                            new Date(a.timestamp).getTime(),
                        )
                        .map((history) => (
                          <div
                            key={history.id}
                            className="border-l-2 border-primary-600 pl-3"
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-sm font-semibold text-neutral-950">
                                {getStatusLabel(history.status)}
                              </span>
                              <span className="text-xs text-neutral-600">
                                {new Date(history.timestamp).toLocaleDateString(
                                  "pt-BR",
                                  {
                                    day: "2-digit",
                                    month: "2-digit",
                                    year: "numeric",
                                  },
                                )}
                                {" às "}
                                {new Date(history.timestamp).toLocaleTimeString(
                                  "pt-BR",
                                  {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  },
                                )}
                              </span>
                            </div>
                            {history.notes && (
                              <p className="text-xs text-neutral-600">
                                {history.notes}
                              </p>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}

            <PriceNegotiationSection
              campaignId={campaignId}
              userId={selectedInfluencer.user_id}
              status={selectedInfluencer.status}
              negotiation={selectedInfluencer.price_negotiation}
            />

            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setIsModalOpen(false);
                  if (selectedInfluencer) openChat(selectedInfluencer);
                }}
              >
                <div className="flex items-center gap-2">
                  <Icon name="MessageCircle" color="#404040" size={16} />
                  <span>Abrir chat</span>
                </div>
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                type="button"
                onClick={() => {
                  const userId =
                    selectedInfluencer.user_id != null &&
                      String(selectedInfluencer.user_id).trim() !== ""
                      ? String(selectedInfluencer.user_id)
                      : null;
                  if (!userId) {
                    toast.error(
                      "Não foi possível abrir o perfil: usuário sem user_id.",
                    );
                    return;
                  }
                  setIsModalOpen(false);
                  setSelectedInfluencer(null);
                  navigate({
                    to: "/influencer/$influencerId",
                    params: { influencerId: userId },
                  });
                }}
              >
                <div className="flex items-center gap-2">
                  <Icon name="User" color="#404040" size={16} />
                  <span>Ver perfil completo</span>
                </div>
              </Button>
            </div>
          </div>
        </Modal>
      )}


      {/* Modal de Rejeição */}
      {!readOnly && selectedInfluencer && isRejectModalOpen && (
        <Modal
          title="Recusar influenciador"
          onClose={() => {
            setIsRejectModalOpen(false);
            setRejectFeedback("");
            setSelectedInfluencer(null);
          }}
        >
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-4">
              <Avatar
                src={selectedInfluencer.avatar}
                alt={selectedInfluencer.name}
                size="lg"
              />
              <div>
                <h3 className="text-lg font-semibold text-neutral-950">
                  {selectedInfluencer.name}
                </h3>
                <p className="text-neutral-600">
                  <SocialHandle
                    username={selectedInfluencer.username}
                    network={selectedInfluencer.socialNetwork ?? selectedInfluencer.social_networks?.[0]?.type}
                  />
                </p>
              </div>
            </div>

            <div className="bg-danger-50 rounded-2xl p-4">
              <p className="text-sm text-danger-900">
                O feedback é obrigatório ao recusar um influenciador. Ele será
                enviado ao influenciador para que possa entender o motivo da
                recusa.
              </p>
            </div>

            <Textarea
              label="Feedback de recusa"
              placeholder="Explique o motivo da recusa..."
              value={rejectFeedback}
              onChange={(e) => setRejectFeedback(e.target.value)}
              error={
                !rejectFeedback.trim() ? "Este campo é obrigatório" : undefined
              }
            />

            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setIsRejectModalOpen(false);
                  setRejectFeedback("");
                  setSelectedInfluencer(null);
                }}
                className="flex-1"
              >
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  if (rejectFeedback.trim()) {
                    handleReject(selectedInfluencer, rejectFeedback);
                  }
                }}
                disabled={!rejectFeedback.trim() || isUpdatingStatus}
                className="flex-1"
              >
                {isUpdatingStatus ? "Processando..." : "Confirmar recusa"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {!readOnly && profileUserId ? (
        <div className="mgv-prof">
          <InfluencerProfileDrawer influencerId={profileUserId} onClose={() => setProfileUserId(null)} />
        </div>
      ) : null}
    </>
  );
}
