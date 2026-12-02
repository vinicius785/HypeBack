import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Av, I } from "@/components/prototype/ui";
import { getUploadUrl } from "@/lib/utils/api";
import {
  bulkAddCampaignGroupMembers,
  createCampaignGroupPost,
  createCampaignGroup,
  deleteCampaignGroupMessage,
  uploadCampaignGroupAttachment,
  listCampaignGroupParticipants,
  listCampaignGroupPosts,
  listCampaignGroups,
  updateCampaignGroupLink,
  uploadCampaignGroupCover,
  type BulkAddResult,
  type CampaignCommunityGroup,
  type CampaignGroupParticipant,
  type CampaignGroupPost,
} from "@/shared/services/campaign-groups";
import { CountUp } from "@/components/home/count-up";
import { fromCampaignPost, type ChatMessage } from "@/components/groups/workspace/chat-message";
import { GroupChatPanel } from "@/components/groups/workspace/group-chat-panel";
import type { ComposerFile, ComposerRules } from "@/components/groups/workspace/group-composer";
import { GroupSummaryCard, type GroupSummaryView } from "@/components/groups/workspace/group-summary-card";
import { GroupDeleteMessage } from "@/components/groups/workspace/group-delete-message";

import {
  GroupAddConfirm,
  GroupAddSummary,
  GroupEditDialog,
  type GroupAddResult,
} from "./group-dialogs";
import {
  campaignStatusLabel,
  entryModeLabel,
  GroupEntryOptions,
  isCampaignApproved,
  type GroupEntryValue,
} from "./group-entry-options";

export const GROUPS_KEY = (campaignId: string) => ["campaign-community-groups", campaignId] as const;

/** 404: o grupo foi excluído ou desvinculado; some da lista, então basta recarregá-la. */
function isGroupGone(error: Error): boolean {
  return (error as Error & { status?: number }).status === 404;
}

interface GroupsTabProps {
  campaignId: string;
  canWrite: boolean;
}

export function GroupsTab({ campaignId, canWrite }: GroupsTabProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [entry, setEntry] = useState<GroupEntryValue>({ autoJoin: true, autoJoinOnApplication: false, removeOnExit: false });
  // Grupo recém-criado: oferece "Adicionar participantes agora" e, ao aceitar, abre a lista no cartão dele.
  const [created, setCreated] = useState<CampaignCommunityGroup | null>(null);
  const [addTarget, setAddTarget] = useState<{ groupId: string; nonce: number } | null>(null);

  const groupsQuery = useQuery({
    queryKey: ["campaign-community-groups", campaignId],
    queryFn: () => listCampaignGroups(campaignId),
  });
  const createMutation = useMutation({
    mutationFn: () =>
      createCampaignGroup(campaignId, {
        name: name.trim(),
        description: description.trim(),
        auto_join_on_approval: entry.autoJoin,
        auto_join_on_application: entry.autoJoinOnApplication,
        remove_on_campaign_exit: entry.removeOnExit,
      }),
    onSuccess: async (group) => {
      setName("");
      setDescription("");
      setCreated(group);
      await queryClient.invalidateQueries({ queryKey: GROUPS_KEY(campaignId) });
      toast.success("Grupo privado criado e vinculado à campanha.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const submit = () => {
    if (name.trim().length < 2 || description.trim().length < 2) {
      toast.error("Informe nome e descrição do grupo.");
      return;
    }
    createMutation.mutate();
  };

  if (groupsQuery.isLoading) {
    return (
      <div className="pv">
        <div className="empty" style={{ padding: "70px 20px", background: "#fff", borderRadius: 32 }}>
          <span className="ei">
            <I n="users" />
          </span>
          <b>Carregando grupos…</b>
        </div>
      </div>
    );
  }
  if (groupsQuery.error) {
    return (
      <div className="pv">
        <div className="empty" style={{ padding: "70px 20px", background: "#fff", borderRadius: 32 }}>
          <span className="ei">
            <I n="users" />
          </span>
          <b>Não foi possível carregar os grupos</b>
          <p>{(groupsQuery.error as Error).message}</p>
          <button className="btn" onClick={() => groupsQuery.refetch()}>
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  const groups = groupsQuery.data ?? [];

  const createForm = (
    <form
      className="gnew-f"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label>
        <span>Nome</span>
        <input
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Ex.: Criadores da campanha"
          autoComplete="off"
        />
      </label>
      <label>
        <span>Descrição</span>
        <textarea
          maxLength={2000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Objetivo e regras essenciais do grupo"
        />
      </label>
      <GroupEntryOptions {...entry} onChange={setEntry} disabled={createMutation.isPending} />
      <button
        type="submit"
        className="btn"
        disabled={createMutation.isPending || name.trim().length < 2 || description.trim().length < 2}
      >
        {createMutation.isPending ? "Criando…" : "Criar e vincular"}
      </button>
    </form>
  );

  return (
    <>
      {groups.length === 0 ? (
        <div className="pv">
          <section className={`gnew ${canWrite ? "" : "solo"}`}>
            <div className="gnew-i">
              <span className="ei">
                <I n="users" />
              </span>
              <b>Nenhum grupo vinculado</b>
              <p>Crie um grupo privado para reunir os participantes desta campanha.</p>
            </div>
            {canWrite && createForm}
          </section>
        </div>
      ) : (
        <>
          {created ? (
            <div className="pv">
              <div className="gnote" role="status">
                <span>
                  <b>{created.name}</b> foi criado. Quem já foi aprovado antes não entra sozinho.
                </span>
                {canWrite ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setAddTarget({ groupId: created.id, nonce: Date.now() });
                      setCreated(null);
                    }}
                  >
                    Adicionar participantes agora
                  </button>
                ) : null}
                <button type="button" className="lnk" onClick={() => setCreated(null)}>
                  Dispensar
                </button>
              </div>
            </div>
          ) : null}
          {groups.map((group) => (
            <CampaignGroupPanel
              key={group.id}
              campaignId={campaignId}
              group={group}
              canWrite={canWrite}
              addNonce={addTarget?.groupId === group.id ? addTarget.nonce : 0}
            />
          ))}
        </>
      )}
    </>
  );
}

function CampaignGroupPanel({
  campaignId,
  group,
  canWrite,
  addNonce,
}: {
  campaignId: string;
  group: CampaignCommunityGroup;
  canWrite: boolean;
  /** Muda quando a pessoa pede "Adicionar participantes agora" (abre a lista de quem ainda não entrou). */
  addNonce: number;
}) {
  const queryClient = useQueryClient();
  const autoJoin = group.auto_join_on_approval;
  const autoJoinOnApplication = group.auto_join_on_application ?? false;
  const entryLabel = entryModeLabel(autoJoin, autoJoinOnApplication);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<CampaignGroupParticipant[] | null>(null);
  const [summary, setSummary] = useState<GroupAddResult | null>(null);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim());
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  // Guarda a linha inteira (e não só o id): o aviso de "não aprovados" precisa da situação de quem foi marcado.
  const [selected, setSelected] = useState<Map<number, CampaignGroupParticipant>>(new Map());
  // Participantes abrem por um botão dentro do cartão; o menu "⋯" guarda a configuração do convite.
  const [view, setView] = useState<GroupSummaryView>("sum");
  const [deletingMessage, setDeletingMessage] = useState<ChatMessage | null>(null);

  useEffect(() => {
    setPage(1);
    setSelected(new Map());
  }, [deferredSearch, status]);

  const participantKey = [
    "campaign-community-group-participants",
    campaignId,
    group.id,
    page,
    deferredSearch,
    status,
  ] as const;
  const participantsQuery = useQuery({
    queryKey: participantKey,
    queryFn: () =>
      listCampaignGroupParticipants(campaignId, group.id, {
        page,
        per_page: 25,
        search: deferredSearch || undefined,
        status,
      }),
  });

  const totalQuery = useQuery({
    queryKey: [
      "campaign-community-group-participants",
      campaignId,
      group.id,
      "total",
    ],
    queryFn: () =>
      listCampaignGroupParticipants(campaignId, group.id, {
        page: 1,
        per_page: 1,
        status: "all",
      }),
  });

  const postsKey = [
    "campaign-community-group-posts",
    campaignId,
    group.id,
  ] as const;
  const postsQuery = useQuery({
    queryKey: postsKey,
    queryFn: () =>
      listCampaignGroupPosts(campaignId, group.id, { per_page: 40 }),
    // O chat se atualiza sozinho enquanto a aba está aberta.
    refetchInterval: 15_000,
  });

  const configMutation = useMutation({
    // Sempre os dois campos juntos: se um faltar, a API assume o padrão e sobrescreve o valor atual.
    mutationFn: (v: GroupEntryValue) =>
      updateCampaignGroupLink(campaignId, group.id, {
        auto_join_on_approval: v.autoJoin,
        auto_join_on_application: v.autoJoinOnApplication,
        remove_on_campaign_exit: v.removeOnExit,
      }),
    onSuccess: async () => {
      setEditing(false);
      await queryClient.invalidateQueries({ queryKey: GROUPS_KEY(campaignId) });
      toast.success("Configuração do grupo salva.");
    },
    onError: async (error: Error) => {
      toast.error(error.message);
      if (isGroupGone(error)) {
        setEditing(false);
        await queryClient.invalidateQueries({ queryKey: GROUPS_KEY(campaignId) });
      }
    },
  });
  const bulkMutation = useMutation({
    mutationFn: (people: CampaignGroupParticipant[]) =>
      bulkAddCampaignGroupMembers(campaignId, group.id, people.map((person) => person.campaign_user_id)),
    onSuccess: async (result, people) => {
      setSelected(new Map());
      setConfirming(null);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["campaign-community-group-participants", campaignId, group.id],
        }),
        queryClient.invalidateQueries({
          queryKey: ["campaign-community-groups", campaignId],
        }),
      ]);
      if (result.meta.failed > 0) setSummary(summarize(result, people));
      else toast.success(`${result.meta.joined} incluído(s), ${result.meta.already_member} já estava(m) no grupo`);
    },
    onError: async (error: Error) => {
      toast.error(error.message);
      setConfirming(null);
      if (isGroupGone(error)) await queryClient.invalidateQueries({ queryKey: GROUPS_KEY(campaignId) });
    },
  });
  /** Sobe os anexos e manda a mensagem: a foto vai em `image_url` (uma por mensagem) e os PDFs em `attachments` (até 3), como nos posts do app. */
  const sendMessage = async (text: string, files: ComposerFile[]) => {
    const uploaded = await Promise.all(
      files.map(async (f) => ({ pdf: f.kind === "pdf", up: await uploadCampaignGroupAttachment(campaignId, group.id, f.file) })),
    );
    await createCampaignGroupPost(campaignId, group.id, text, {
      imageUrl: uploaded.find((u) => !u.pdf)?.up.url ?? null,
      attachments: uploaded.filter((u) => u.pdf).map((u) => u.up.url),
    });
    await queryClient.invalidateQueries({ queryKey: postsKey });
  };
  const deleteMessage = useMutation({
    mutationFn: (messageId: string) => deleteCampaignGroupMessage(campaignId, group.id, messageId),
    onSuccess: async () => {
      setDeletingMessage(null);
      toast.success("Mensagem apagada.");
      await queryClient.invalidateQueries({ queryKey: postsKey });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const coverInputRef = useRef<HTMLInputElement>(null);
  const coverMutation = useMutation({
    mutationFn: (file: File) =>
      uploadCampaignGroupCover(campaignId, group.id, file),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["campaign-community-groups", campaignId],
      });
      toast.success("Capa do grupo atualizada.");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const handleCoverSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A capa deve ter no máximo 5 MB.");
      return;
    }
    coverMutation.mutate(file);
  };

  const rows = participantsQuery.data?.data ?? [];
  const selectableIds = useMemo(
    () => rows.filter((row) => !row.is_member).map((row) => row.campaign_user_id),
    [rows],
  );
  const allSelected =
    selectableIds.length > 0 &&
    selectableIds.every((id) => selected.has(id));

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Map(rows.filter((row) => !row.is_member).map((row) => [row.campaign_user_id, row])) : new Map());
  };
  const toggleOne = (row: CampaignGroupParticipant, checked: boolean) => {
    setSelected((current) => {
      const next = new Map(current);
      if (checked) next.set(row.campaign_user_id, row);
      else next.delete(row.campaign_user_id);
      return next;
    });
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(group.share_url);
      toast.success("Link seguro copiado. Cole-o no chat da campanha.");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!selectAllRef.current) return;
    const n = selectableIds.filter((id) => selected.has(id)).length;
    selectAllRef.current.indeterminate = n > 0 && n < selectableIds.length;
  }, [selected, selectableIds]);

  const showCb = canWrite && selectableIds.length > 0;
  const total = participantsQuery.data?.meta.total ?? 0;
  const totalPages = participantsQuery.data?.meta.total_pages ?? 0;
  const joinedCount = group.members_count;
  const allTotal = totalQuery.data?.meta.total;
  const tabs: [string, string][] = [
    ["all", "Todos"],
    ["joined", "Incluídos"],
    ["pending", "Não incluídos"],
    ["failed", "Com falha"],
  ];
  // Histórico: a consulta acima traz as 40 mensagens mais novas (e se atualiza sozinha). As mais antigas vêm por cursor, sob demanda,
  // e ficam guardadas aqui para a atualização automática não apagá-las.
  const [older, setOlder] = useState<{ posts: CampaignGroupPost[]; cursor: string | null | undefined }>({ posts: [], cursor: undefined });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  // `undefined` = ainda não pediu nenhuma página antiga: o cursor é o da primeira página.
  const nextCursor = older.cursor === undefined ? (postsQuery.data?.meta.next_cursor ?? null) : older.cursor;
  const loadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await listCampaignGroupPosts(campaignId, group.id, { per_page: 40, cursor: nextCursor });
      setOlder((prev) => ({ posts: [...prev.posts, ...page.data], cursor: page.meta.next_cursor }));
    } catch (error) {
      setOlderError(error instanceof Error ? error.message : "Não foi possível carregar as mensagens anteriores.");
    } finally {
      setLoadingOlder(false);
    }
  };
  // "As minhas" (do lado direito): as de quem está logado; sem o id da mensagem, cai na origem das publicações antigas.
  const me = queryClient.getQueryData<{ id?: number | string }>(["get-current-user"]);
  const isMine = (post: { author_id?: string; origin: string }) =>
    post.author_id !== undefined && me?.id !== undefined ? post.author_id === String(me.id) : post.origin === "backoffice";
  // A API devolve do mais novo para o mais antigo; o chat lê de cima para baixo, com a última mensagem embaixo.
  const chat = useMemo(() => {
    const seen = new Set<string>();
    return [...(postsQuery.data?.data ?? []), ...older.posts]
      .filter((post) => (seen.has(post.id) ? false : (seen.add(post.id), true)))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((post) => fromCampaignPost(post, isMine(post)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postsQuery.data, older.posts, me?.id]);
  const openAdd = () => {
    setStatus("pending");
    setView("part");
  };
  useEffect(() => {
    if (addNonce > 0) {
      setStatus("pending");
      setView("part");
    }
  }, [addNonce]);
  const missing = allTotal !== undefined ? Math.max(0, allTotal - joinedCount) : undefined;

  const logo = (size: number) =>
    group.cover_url ? <img src={getUploadUrl(group.cover_url)} alt="" /> : <Av name={group.name} size={size} />;
  return (
    <div className="pv">
      <div className="gcm">
        <GroupSummaryCard
          id={group.id}
          name={group.name}
          subtitle="Grupo privado da campanha"
          description={group.description}
          coverUrl={group.cover_url}
          joined={joinedCount}
          total={allTotal}
          tiles={[
            { label: "Faltam entrar", value: missing === undefined ? "—" : <CountUp value={missing} /> },
            { label: "Entrada", value: entryLabel, on: autoJoin || autoJoinOnApplication },
          ]}
          canWrite={canWrite}
          addLabel="Adicionar participantes ao grupo"
          onAdd={openAdd}
          menuHeading={`Entrada: ${entryLabel.toLowerCase()}`}
          menuItems={[
            ...(canWrite ? [{ id: "edit", label: "Editar grupo", icon: "gear", onSelect: () => setEditing(true) }] : []),
            { id: "link", label: "Copiar link do convite", icon: "link", separatorBefore: true, onSelect: () => void copyLink() },
            ...(canWrite
              ? [
                  {
                    id: "cover",
                    label: coverMutation.isPending ? "Enviando capa…" : group.cover_url ? "Alterar capa" : "Adicionar capa",
                    icon: "image",
                    disabled: coverMutation.isPending,
                    onSelect: () => coverInputRef.current?.click(),
                  },
                ]
              : []),
          ]}
          view={view}
          onViewChange={setView}
          participantsSubtitle={`${joinedCount} no grupo${allTotal !== undefined ? ` · ${allTotal} participantes` : ""}`}
          participants={
            <>
        <div className="gp-tabs" role="tablist" aria-label="Situação dos participantes">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={status === k} className={status === k ? "on" : ""} onClick={() => setStatus(k)}>
              {l}
              {status === k && participantsQuery.data ? <em>{total}</em> : null}
            </button>
          ))}
        </div>
        <label className="gp-find">
          <I n="search" cls="sm" />
          <input
            placeholder="Buscar participante"
            aria-label="Buscar participante"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            autoComplete="off"
          />
        </label>

        <div className="gpl-w">
          {participantsQuery.isLoading ? (
            <p className="gp-empty">Carregando participantes…</p>
          ) : participantsQuery.error ? (
            <p className="gp-empty">{(participantsQuery.error as Error).message}</p>
          ) : rows.length === 0 ? (
            <p className="gp-empty">Nenhum participante com este filtro.</p>
          ) : (
            <div className="ctlist gpl">
              {showCb ? (
                <label className="gpl-all">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Selecionar todos"
                    checked={allSelected}
                    onChange={(event) => toggleAll(event.target.checked)}
                  />
                  Selecionar todos os não incluídos
                </label>
              ) : null}
              {rows.map((row) => {
                const st = row.is_member ? "joined" : row.sync_status === "failed" ? "failed" : "pending";
                const attempts = row.sync_attempts ?? 0;
                return (
                  <div key={row.campaign_user_id} className={`gpr${selected.has(row.campaign_user_id) ? " on" : ""}`}>
                    <span className="gpr-c">
                      {!row.is_member && canWrite ? (
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${row.name}`}
                          checked={selected.has(row.campaign_user_id)}
                          onChange={(event) => toggleOne(row, event.target.checked)}
                        />
                      ) : null}
                    </span>
                    <Av name={row.name} size={36} />
                    <div className="gpr-m">
                      <b title={row.name}>{row.name}</b>
                      <small title={row.sync_error ?? row.email}>
                        {st === "failed" && attempts > 0 ? `${attempts} tentativa${attempts > 1 ? "s" : ""} sem sucesso` : row.email}
                      </small>
                    </div>
                    {!row.is_member ? (
                      <span className="gsp" data-approved={isCampaignApproved(row.campaign_status)}>
                        {campaignStatusLabel(row.campaign_status)}
                      </span>
                    ) : null}
                    {st === "joined" ? (
                      <span className="gsp joined">
                        <i />
                        Incluído
                      </span>
                    ) : canWrite ? (
                      <button
                        type="button"
                        className="gpr-a"
                        disabled={bulkMutation.isPending}
                        aria-label={`${st === "failed" ? "Tentar de novo" : "Incluir"} ${row.name}`}
                        onClick={() => setConfirming([row])}
                      >
                        <I n={st === "failed" ? "refresh" : "plus"} cls="sm" />
                        {st === "failed" ? "Tentar" : "Incluir"}
                      </button>
                    ) : (
                      <span className="gsp">{st === "failed" ? "Falhou" : "Não incluído"}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {totalPages > 1 ? (
          <div className="gp-pg">
            <small>
              Página {page} de {totalPages} · {total}
            </small>
            <span>
              <button type="button" className="lnk" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </button>
              <button type="button" className="lnk" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Próxima
              </button>
            </span>
          </div>
        ) : null}

        <div className={`gp-bar${selected.size > 0 ? " show" : ""}`} aria-hidden={selected.size === 0}>
          <span className="gbc">{selected.size}</span>
          <b>selecionado{selected.size > 1 ? "s" : ""}</b>
          <span style={{ flex: 1 }} />
          <button type="button" className="lnk" tabIndex={selected.size ? 0 : -1} onClick={() => setSelected(new Map())}>
            Limpar
          </button>
          <button
            type="button"
            className="gbtn"
            tabIndex={selected.size ? 0 : -1}
            disabled={bulkMutation.isPending}
            onClick={() => setConfirming([...selected.values()])}
          >
            <I n="plus" cls="sm" />
            Adicionar selecionados ({selected.size})
          </button>
        </div>
            </>
          }
        >
          <input ref={coverInputRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={handleCoverSelect} />
        </GroupSummaryCard>

        <GroupChatPanel
          name={group.name}
          logo={logo(40)}
          membersCount={group.members_count}
          canWrite={canWrite}
          readOnlyNote="Só quem gerencia a campanha envia mensagens ao grupo."
          rules={CAMPAIGN_COMPOSER_RULES}
          onSend={sendMessage}
          feed={{
            messages: chat,
            loading: postsQuery.isLoading,
            error: postsQuery.error ? (postsQuery.error as Error).message : null,
            hasMore: !!nextCursor,
            loadingMore: loadingOlder,
            loadMoreError: olderError,
            onLoadMore: () => void loadOlder(),
            onDelete: canWrite ? setDeletingMessage : undefined,
          }}
        />
      </div>
      {deletingMessage ? (
        <GroupDeleteMessage
          message={deletingMessage}
          pending={deleteMessage.isPending}
          onConfirm={() => deleteMessage.mutate(deletingMessage.id)}
          onClose={() => setDeletingMessage(null)}
        />
      ) : null}
      {editing ? (
        <GroupEditDialog
          groupName={group.name}
          initial={{ autoJoin: group.auto_join_on_approval, autoJoinOnApplication, removeOnExit: group.remove_on_campaign_exit }}
          saving={configMutation.isPending}
          onSave={(value) => configMutation.mutate(value)}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {confirming ? (
        <GroupAddConfirm
          people={confirming}
          adding={bulkMutation.isPending}
          onConfirm={() => bulkMutation.mutate(confirming)}
          onClose={() => setConfirming(null)}
        />
      ) : null}
      {summary ? <GroupAddSummary result={summary} onClose={() => setSummary(null)} /> : null}
    </div>
  );
}

/** Junta o resultado por pessoa com o nome de quem foi enviado, para mostrar o motivo de cada falha. */
function summarize(result: BulkAddResult, people: CampaignGroupParticipant[]): GroupAddResult {
  const byId = new Map(people.map((person) => [person.campaign_user_id, person.name]));
  return {
    joined: result.meta.joined,
    alreadyMember: result.meta.already_member,
    failures: result.data
      .filter((item) => item.status === "failed")
      .map((item) => ({
        name: byId.get(item.campaign_user_id) ?? `Participante ${item.campaign_user_id}`,
        reason: item.error ?? item.message ?? item.sync_error ?? "Sem detalhe do motivo.",
      })),
  };
}

/** Uma foto e até 3 PDFs por mensagem, 10 MB cada (o post guarda uma imagem e uma lista de PDFs). */
const CAMPAIGN_COMPOSER_RULES: ComposerRules = {
  accept: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  maxBytes: 10 * 1024 * 1024,
  maxPdfs: 3,
  dropHint: "1 foto (JPG, PNG, WebP) e até 3 PDFs, 10 MB cada",
};
