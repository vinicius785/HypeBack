import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { I } from "@/components/prototype/ui";
import { LIVE_STATUS_META } from "@/components/lives/live-status-badge";
import { LiveForm, type LiveFormSubmit } from "@/components/lives/live-form";
import { LiveStudio } from "@/components/lives/live-studio";
import { LiveMetrics } from "@/components/lives/live-metrics";
import { LiveChat } from "@/components/lives/live-chat";
import { LiveDetails, LivePoster, LiveReadyBar, LiveSummaryBar, LiveMoreMenu, StudioRail, useClock, useCountdown, type ChecklistItem, type StudioPanel } from "@/components/lives/live-control";
import {
  useCancelLive,
  useEndLive,
  useLive,
  useRemoveLive,
  useRefreshBroadcasterToken,
  useStartLive,
  useUpdateLive,
} from "@/hooks/use-lives";
import { useLiveSocket } from "@/hooks/use-live-socket";
import {
  closeLivePoll,
  createLiveIngress,
  createLivePoll,
  getLiveIngress,
  listLivePolls,
  uploadLiveChatFile,
  uploadLiveThumbnail,
  type LiveIngressCredentials,
} from "@/shared/services/lives";
import { useWorkspacePermissions } from "@/contexts/workspace-context";
import { getUploadUrl } from "@/lib/utils/api";

import "@/styles/prototype-lives-studio.css";
import type { BroadcasterCredentials, LiveComment, LivePollDto } from "@/shared/types";
import { toLivePoll, type NewPoll } from "@/components/lives/live-chat-extras";

export const Route = createFileRoute("/(private)/(app)/lives/$liveId")({
  component: RouteComponent,
});

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function RouteComponent() {
  const { liveId } = Route.useParams();
  const navigate = useNavigate();
  const permissions = useWorkspacePermissions();
  const canBroadcast = permissions.community_lives_write;

  const { data: live, isLoading, error } = useLive(liveId);

  const startMutation = useStartLive();
  const endMutation = useEndLive();
  const cancelMutation = useCancelLive();
  const removeMutation = useRemoveLive();
  const updateMutation = useUpdateLive(liveId);
  const refreshTokenMutation = useRefreshBroadcasterToken();

  const [broadcaster, setBroadcaster] = useState<BroadcasterCredentials | null>(
    null,
  );
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [pollDtos, setPollDtos] = useState<LivePollDto[]>([]);
  const [pollNow, setPollNow] = useState(() => Date.now());
  const [views, setViews] = useState(0);
  const [likes, setLikes] = useState(0);
  const [peak, setPeak] = useState(0);
  const [showEdit, setShowEdit] = useState(false);
  const [panel, setPanel] = useState<StudioPanel | null>(null);
  const [confirm, setConfirm] = useState<
    "end" | "cancel" | "remove" | null
  >(null);
  const tokenRequestedRef = useRef(false);

  // Destino RTMP externo (OBS/vMix → live) — #41.
  const [ingress, setIngress] = useState<LiveIngressCredentials | null>(null);
  const [ingressLoading, setIngressLoading] = useState(false);

  const isLive = live?.status === "live";
  const isUpcoming = live?.status === "upcoming";
  const countdown = useCountdown(live?.scheduled_at, isUpcoming);
  const clock = useClock(live?.scheduled_at, isUpcoming);

  // Enquetes: lista inicial ao entrar numa live no ar; depois os frames `poll` / `poll_closed` atualizam.
  const upsertPoll = (poll: LivePollDto) =>
    setPollDtos((list) => (list.some((p) => p.id === poll.id) ? list.map((p) => (p.id === poll.id ? poll : p)) : [poll, ...list]));
  useEffect(() => {
    if (!isLive || !canBroadcast) {
      setPollDtos([]);
      return;
    }
    let active = true;
    listLivePolls(liveId)
      .then((list) => active && setPollDtos(list))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isLive, canBroadcast, liveId]);
  // O "restam N min" das enquetes abertas anda sem precisar de frame.
  useEffect(() => {
    if (!pollDtos.some((p) => p.status === "open" && p.ends_at)) return;
    const timer = window.setInterval(() => setPollNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [pollDtos]);

  const handleCreatePoll = async (poll: NewPoll) => {
    try {
      upsertPoll(
        await createLivePoll(liveId, {
          question: poll.question,
          options: poll.options,
          ...(poll.durationSeconds ? { duration_seconds: poll.durationSeconds } : {}),
        }),
      );
      toast.success("Enquete aberta.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      toast.error(
        message.includes("LIVE_POLL_ALREADY_OPEN") ? "Já existe uma enquete aberta. Encerre-a antes de abrir outra." : message || "Não foi possível abrir a enquete.",
      );
    }
  };
  const handleClosePoll = async (pollId: string) => {
    try {
      upsertPoll(await closeLivePoll(liveId, pollId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível encerrar a enquete.");
    }
  };

  const handleGenerateIngress = async () => {
    setIngressLoading(true);
    try {
      const creds = await createLiveIngress(liveId);
      setIngress(creds);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Não foi possível gerar o RTMP.",
      );
    } finally {
      setIngressLoading(false);
    }
  };

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copiado.`);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };

  // Semeia contadores do snapshot do detalhe; o socket sobrepõe em tempo real.
  useEffect(() => {
    if (live) {
      setViews(live.views_count);
      setLikes(live.likes_count);
    }
  }, [live?.views_count, live?.likes_count]);

  // Pico de espectadores observado nesta sessão (card "Pico" do estúdio).
  useEffect(() => {
    if (isLive) setPeak((p) => Math.max(p, views));
  }, [isLive, views]);

  // As credenciais vivem no LiveKit, não no estado do navegador. Recuperá-las
  // permite recarregar/reabrir a tela sem perder servidor e stream key.
  useEffect(() => {
    let active = true;

    if (!canBroadcast || (!isUpcoming && !isLive)) {
      setIngress(null);
      return () => {
        active = false;
      };
    }

    setIngressLoading(true);
    getLiveIngress(liveId)
      .then((credentials) => {
        if (active) setIngress(credentials);
      })
      .catch(() => {
        // Ausência/indisponibilidade na consulta não bloqueia a página; o POST
        // exibirá um erro acionável caso o usuário tente gerar as credenciais.
        if (active) setIngress(null);
      })
      .finally(() => {
        if (active) setIngressLoading(false);
      });

    return () => {
      active = false;
    };
  }, [canBroadcast, isLive, isUpcoming, liveId]);

  // Ao reabrir uma live já no ar (sem credenciais em memória), re-minta o token
  // de publish para reconectar o estúdio.
  useEffect(() => {
    if (!isLive) {
      tokenRequestedRef.current = false;
      return;
    }
    if (!canBroadcast || broadcaster || tokenRequestedRef.current) return;
    tokenRequestedRef.current = true;
    refreshTokenMutation
      .mutateAsync(liveId)
      .then(setBroadcaster)
      .catch((err) => {
        tokenRequestedRef.current = false;
        toast.error(
          err instanceof Error
            ? err.message
            : "Não foi possível obter as credenciais de transmissão.",
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, canBroadcast, broadcaster, liveId]);

  // Realtime: chat + contadores enquanto no ar.
  const liveSocket = useLiveSocket({
    liveId,
    enabled: isLive,
    onComment: (c) =>
      setComments((prev) =>
        prev.some((x) => x.id === c.id) ? prev : [...prev, c],
      ),
    onLikeBurst: (n) => setLikes(n),
    onViewerCount: (n) => setViews(n),
    onPoll: upsertPoll,
    onPollClosed: upsertPoll,
    onError: (message) => toast.error(message),
  });

  const handleStart = async () => {
    try {
      const res = await startMutation.mutateAsync(liveId);
      tokenRequestedRef.current = true;
      setBroadcaster(res.broadcaster);
      toast.success("Você está no ar!");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Falha ao iniciar.";
      toast.error(
        msg.includes("streaming_unavailable") || msg.toLowerCase().includes("stream")
          ? "Streaming indisponível: configure o provedor (LiveKit) no servidor."
          : msg,
      );
    }
  };

  const handleConfirm = async () => {
    try {
      if (confirm === "end") {
        await endMutation.mutateAsync(liveId);
        setBroadcaster(null);
        toast.success("Live encerrada.");
      } else if (confirm === "cancel") {
        await cancelMutation.mutateAsync(liveId);
        toast.success("Agendamento cancelado.");
      } else if (confirm === "remove") {
        await removeMutation.mutateAsync(liveId);
        toast.success("Live removida do histórico.");
        await navigate({ to: "/lives" });
      }
      setConfirm(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha na operação.");
    }
  };

  const handleEdit = async (values: LiveFormSubmit, thumbnailFile: File | null) => {
    try {
      let thumbnailUrl = live?.thumbnail_url ?? null;
      if (thumbnailFile) {
        try {
          const uploaded = await uploadLiveThumbnail(thumbnailFile);
          thumbnailUrl = uploaded.url;
        } catch {
          toast.warning("Não foi possível enviar a nova thumbnail.");
        }
      }
      await updateMutation.mutateAsync({
        title: values.title,
        description: values.description,
        host_display_name: values.host_display_name,
        thumbnail_url: thumbnailUrl,
        scheduled_at: values.scheduled_at,
      });
      toast.success("Live atualizada.");
      setShowEdit(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar.");
    }
  };

  const handleTokenExpired = () => {
    refreshTokenMutation
      .mutateAsync(liveId)
      .then(setBroadcaster)
      .catch(() => toast.error("Sessão de transmissão expirou. Recarregue a página."));
  };

  // ---------------------------------------------------------------- estados

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-primary-600" />
      </div>
    );
  }

  if (error || !live) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <Icon name="TriangleAlert" size={28} color="#dc2626" />
        <p className="text-lg font-semibold text-neutral-950">
          Live não encontrada
        </p>
        <span className="text-sm text-neutral-600">
          {error instanceof Error ? error.message : "Ela pode ter sido removida."}
        </span>
        <Link to="/lives" className="text-sm font-semibold text-primary-600">
          Voltar para Lives
        </Link>
      </div>
    );
  }

  const isEnded = live.status === "ended";
  const isCancelled = live.status === "cancelled";
  const thumb = getUploadUrl(live.thumbnail_url ?? undefined);
  const vodUrl = getUploadUrl(live.recording_url ?? undefined);
  const timeLabel = formatDateTime(
    isUpcoming ? live.scheduled_at : isLive ? live.started_at : live.ended_at,
  );

  const statusMeta = LIVE_STATUS_META[live.status];
  const stateText = timeLabel
    ? isUpcoming
      ? `Agendada para ${timeLabel}`
      : isLive
        ? `No ar desde ${timeLabel}`
        : `Encerrada em ${timeLabel}`
    : null;
  const stageMsg = isUpcoming
    ? "Aguardando início da transmissão"
    : isCancelled
      ? "Live cancelada"
      : live.recording_status === "processing"
        ? "Processando gravação..."
        : live.recording_status === "failed"
          ? "A gravação não pôde ser processada"
          : "Transmissão encerrada";
  const checklist: ChecklistItem[] = [
    { label: "Capa", hint: thumb ? "Enviada" : "Sem capa: aparece só o título (opcional)", state: thumb ? "ok" : "optional" },
    { label: "Descrição", hint: live.description ? "Preenchida" : "Ajuda o público a saber do que se trata", state: live.description ? "ok" : "optional" },
    { label: "Encoder externo (OBS)", hint: ingress ? "Servidor e chave prontos" : "Opcional: só se for transmitir por OBS ou vMix", state: ingress ? "ok" : "optional" },
    { label: "Horário", hint: stateText ?? "Defina quando a live começa", state: "ok" },
  ];
  const railTabs: Array<{ id: StudioPanel; label: string; icon: string }> = [
    { id: "chat", label: "Chat", icon: "msg" },
    { id: "about", label: "Detalhes", icon: "notepad" },
    ...(!isUpcoming && !isCancelled ? [{ id: "stats" as const, label: "Métricas", icon: "chart" }] : []),
    ...((isUpcoming || isLive) && canBroadcast ? [{ id: "encoder" as const, label: "Transmissão", icon: "link" }] : []),
  ];
  // Antes da live o chat está vazio: abre em "Detalhes"; durante e depois, no chat.
  const activePanel: StudioPanel = panel && railTabs.some((tab) => tab.id === panel) ? panel : isUpcoming ? "about" : "chat";
  const summaryItems = [
    { label: "Espectadores", value: views.toLocaleString("pt-BR") },
    { label: "Curtidas", value: likes.toLocaleString("pt-BR") },
    ...(isEnded ? [{ label: "Duração", value: live.duration_seconds != null ? `${Math.floor(live.duration_seconds / 60)} min` : "—" }] : []),
  ];
  const showVod = isEnded && !!vodUrl && live.recording_status === "ready";
  const confirmPending =
    endMutation.isPending || cancelMutation.isPending || removeMutation.isPending;

  return (
    <>
      <div className="pv">
        <div className="wrap" style={{ maxWidth: "none" }}>
          <nav className="lvc-crumb" aria-label="Você está em">
            <Link to="/lives" className="lvc-back">
              <I n="back" cls="sm" />
              Comunidade
            </Link>
            <i aria-hidden="true">/</i>
            <b>Lives</b>
          </nav>


          <section className="lvs-page lvk" aria-label="Estúdio">
          <header className="lvc-hd">
            <div className="lvc-id">
              <div className="lvs-hd-t">
                <h1>{live.title}</h1>
                <span className={`pill${isLive ? " k" : ""}`}>
                  {isLive && <i className="lvx-dot" style={{ margin: 0 }} />}
                  {statusMeta.label}
                </span>
              </div>
              <ul className="lvc-meta">
                {timeLabel ? (
                  <li>
                    <I n={isLive ? "video" : "cal"} cls="sm" />
                    {stateText}
                  </li>
                ) : null}
                {countdown ? (
                  <li className="soon">
                    <I n="clock" cls="sm" />
                    {countdown}
                  </li>
                ) : null}
                {live.host_display_name ? (
                  <li>
                    <I n="user" cls="sm" />
                    {live.host_display_name}
                  </li>
                ) : null}
              </ul>
            </div>

            {canBroadcast && (
              <div className="lvc-act">
                {isUpcoming && (
                  <button type="button" className="lvc-b" onClick={() => setShowEdit(true)}>
                    <I n="gear" cls="sm" />
                    Editar
                  </button>
                )}
                {(isUpcoming || isLive) && (
                  <button type="button" className="lvc-b" onClick={handleGenerateIngress} disabled={ingressLoading}>
                    <I n="link" cls="sm" />
                    {ingressLoading ? "Carregando…" : ingress ? "Credenciais RTMP" : "Configurar OBS"}
                  </button>
                )}
                {isUpcoming && (
                  <button type="button" className="lvc-b go" onClick={handleStart} disabled={startMutation.isPending}>
                    <i className="lvx-rec" style={{ margin: 0 }} />
                    {startMutation.isPending ? "Iniciando…" : "Ir ao vivo"}
                  </button>
                )}
                {isLive && !broadcaster && (
                  <button type="button" className="lvc-b stop" onClick={() => setConfirm("end")}>
                    <I n="x" cls="sm" />
                    Encerrar live
                  </button>
                )}
                <LiveMoreMenu
                  items={[
                    ...(isUpcoming ? [{ label: "Cancelar agendamento", icon: "ban", onClick: () => setConfirm("cancel") }] : []),
                    ...(!isLive ? [{ label: "Remover live", icon: "trash", danger: true, onClick: () => setConfirm("remove") }] : []),
                  ]}
                />
              </div>
            )}
          </header>
            {/* Palco: estúdio (ao vivo) / gravação / estado estático, com a barra de controles embaixo */}
            {isLive && broadcaster ? (
              <LiveStudio
                credentials={broadcaster}
                onTokenExpired={handleTokenExpired}
                onError={(m) => toast.error(m)}
                views={views}
                likes={likes}
                startedAt={live.started_at}
                onEnd={canBroadcast ? () => setConfirm("end") : undefined}
              />
            ) : showVod ? (
              <div className="lvs-l">
                <div className="lvs-fr">
                  <div className="lvs-v vod">
                    <video key={vodUrl} controls playsInline poster={thumb} src={vodUrl} />
                  </div>
                </div>
                <LiveSummaryBar items={summaryItems} />
              </div>
            ) : isLive ? (
              <div className="lvs-l">
                <div className="lvs-fr">
                  <div className="lvs-ov">
                    <div className="lvs-sp" />
                    <span>Preparando estúdio de transmissão...</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="lvs-l idle">
                <LivePoster
                  cover={thumb}
                  title={live.title}
                  host={live.host_display_name}
                  clock={isUpcoming ? clock : null}
                  icon={isCancelled ? "ban" : "video"}
                  message={stageMsg}
                />
                {isUpcoming ? <LiveReadyBar items={checklist} /> : isEnded ? <LiveSummaryBar items={summaryItems} /> : null}
              </div>
            )}

            {/* Painel do estúdio: muda conforme a aba do trilho */}
            <div className="lvs-r lvk-panel" role="tabpanel">
              {activePanel === "chat" &&
                (isUpcoming ? (
                  <LiveChat comments={[]} idle showComposer />
                ) : isLive ? (
                  <LiveChat
                    comments={comments}
                    connected={liveSocket.connected}
                    onSend={liveSocket.sendComment}
                    onUpload={(file) => uploadLiveChatFile(liveId, file)}
                    polls={pollDtos.map((dto) => toLivePoll(dto, pollNow))}
                    onCreatePoll={handleCreatePoll}
                    onClosePoll={handleClosePoll}
                  />
                ) : (
                  <LiveChat comments={[]} idle idleText="O chat ao vivo fica disponível apenas durante a transmissão." />
                ))}

              {activePanel === "about" && (
                <LiveDetails
                  cover={thumb}
                  title={live.title}
                  description={live.description}
                  rows={[
                    { icon: "cal", label: isUpcoming ? "Agendada para" : isLive ? "No ar desde" : "Data", value: timeLabel ?? "—" },
                    { icon: "user", label: "Apresentador", value: live.host_display_name || "Nome do workspace" },
                    { icon: "users", label: "Criada por", value: live.creator?.name ?? "—" },
                  ]}
                />
              )}

              {activePanel === "stats" && (
                <LiveMetrics views={views} likes={likes} peak={peak} durationSeconds={isEnded ? live.duration_seconds : undefined} isLive={isLive} />
              )}

              {activePanel === "encoder" && (
                <section className="lvc-card lvs-rt" aria-label="Encoder externo">
                  <h4>Encoder externo (OBS, vMix…)</h4>
                  {ingress ? (
                    <>
                      <small>
                        {isUpcoming
                          ? "Configure o encoder agora. Inicie a transmissão no OBS somente depois de clicar em ‘Ir ao vivo’."
                          : "No seu encoder, use o servidor e a chave abaixo. A transmissão entra nesta mesma live."}
                      </small>
                      <div className="row">
                        <input readOnly aria-label="Servidor (RTMP URL)" value={ingress.rtmp_url} />
                        <button type="button" className="btn" onClick={() => copyToClipboard(ingress.rtmp_url, "Servidor")}>
                          Copiar
                        </button>
                      </div>
                      <div className="row">
                        <input readOnly type="password" aria-label="Chave de transmissão (Stream Key)" value={ingress.stream_key} />
                        <button type="button" className="btn" onClick={() => copyToClipboard(ingress.stream_key, "Chave de transmissão")}>
                          Copiar
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <small>Transmita por um programa externo (OBS, vMix) gerando o servidor e a chave desta live.</small>
                      {canBroadcast ? (
                        <button type="button" className="btn" onClick={handleGenerateIngress} disabled={ingressLoading}>
                          {ingressLoading ? "Carregando…" : "Gerar servidor e chave"}
                        </button>
                      ) : null}
                    </>
                  )}
                </section>
              )}

              {isLive && confirm === "end" && (
                <div className="lvs-ft on">
                  <div className="lvs-cf">
                    <b>Encerrar a transmissão?</b>
                    <small>Os espectadores serão desconectados e a gravação ficará disponível no histórico quando processada.</small>
                    <div>
                      <button type="button" className="btn out" onClick={() => setConfirm(null)}>
                        Continuar ao vivo
                      </button>
                      <button type="button" className="btn dng2" onClick={handleConfirm} disabled={confirmPending}>
                        Encerrar
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <StudioRail tabs={railTabs} value={activePanel} onChange={setPanel} />
          </section>
        </div>
      </div>

      {/* Modal de edição (Tailwind, fora do .pv) */}
      {showEdit && (
        <>
          <LiveForm
            initial={{
              title: live.title,
              description: live.description,
              host_display_name: live.host_display_name,
              scheduled_at: live.scheduled_at,
            }}
            initialThumbnailUrl={thumb}
            submitLabel="Salvar alterações"
            submittingLabel="Salvando..."
            isSubmitting={updateMutation.isPending}
            onSubmit={handleEdit}
            onCancel={() => setShowEdit(false)}
          />
        </>
      )}

      {/* Confirmações de cancelar/remover (o "encerrar" é inline no estúdio) */}
      {confirm && !(confirm === "end" && isLive) && (
        <Modal
          title={
            confirm === "end"
              ? "Encerrar transmissão?"
              : confirm === "cancel"
                ? "Cancelar agendamento?"
                : "Remover live?"
          }
          onClose={() => setConfirm(null)}
          panelClassName="max-w-md"
        >
          <div className="flex flex-col gap-4">
            <p className="text-sm text-neutral-700">
              {confirm === "end"
                ? "A transmissão será finalizada para todos os espectadores e a gravação ficará disponível no histórico quando processada. Esta ação não pode ser desfeita."
                : confirm === "cancel"
                  ? "A live agendada será cancelada e não ficará visível para os usuários."
                  : "A live deixará de aparecer no histórico. O registro será mantido internamente para auditoria."}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirm(null)}
                className="h-10 rounded-full px-4"
              >
                Voltar
              </Button>
              <Button
                type="button"
                onClick={handleConfirm}
                disabled={confirmPending}
                className={
                  confirm === "cancel"
                    ? "h-10 rounded-full px-4"
                    : "h-10 rounded-full bg-red-600 px-4 hover:bg-red-700"
                }
              >
                <span className="font-semibold text-white">
                  {confirm === "end"
                    ? "Encerrar"
                    : confirm === "cancel"
                      ? "Cancelar agendamento"
                      : "Remover live"}
                </span>
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
