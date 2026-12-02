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
          placeholder="Ex.: Creators da campanha"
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
  const [postDraft, setPostDraft] = useState("");
  // Participantes abrem por um botão dentro do cartão; o menu "⋯" guarda a configuração do convite.
  const [view, setView] = useState<"sum" | "part">("sum");
  const [menuOpen, setMenuOpen] = useState(false);
  // Fotos e PDFs escolhidos para a próxima mensagem (sobem no envio).
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<PendingFile[]>([]);
  filesRef.current = files;
  useEffect(() => () => filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)), []);
  const menuRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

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
  const postMutation = useMutation({
    mutationFn: async () => {
      // A foto vai em `image_url` (uma por mensagem) e os PDFs em `attachments` (até 3), como nos posts do app.
      const uploaded = await Promise.all(
        files.map(async (f) => ({ pdf: !f.preview, up: await uploadCampaignGroupAttachment(campaignId, group.id, f.file) })),
      );
      await createCampaignGroupPost(campaignId, group.id, postDraft.trim(), {
        imageUrl: uploaded.find((u) => !u.pdf)?.up.url ?? null,
        attachments: uploaded.filter((u) => u.pdf).map((u) => u.up.url),
      });
    },
    onSuccess: async () => {
      setPostDraft("");
      files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
      setFiles([]);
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

  const canSend = (postDraft.trim().length > 0 || files.length > 0) && !postMutation.isPending;
  const submitPost = () => {
    if (canSend) postMutation.mutate();
  };
  const addFiles = (list: File[]) => {
    const next = [...files];
    for (const file of list) {
      if (!ATTACH_TYPES.includes(file.type)) {
        toast.error(`${file.name}: só fotos (JPG, PNG, WebP) e PDFs.`);
        continue;
      }
      if (file.size > ATTACH_MAX_BYTES) {
        toast.error(`${file.name}: o limite é de 10 MB por arquivo.`);
        continue;
      }
      const isImage = file.type.startsWith("image/");
      if (isImage && next.some((f) => f.preview)) {
        toast.error("Só uma foto por mensagem.");
        continue;
      }
      if (!isImage && next.filter((f) => !f.preview).length >= ATTACH_MAX_PDFS) {
        toast.error(`No máximo ${ATTACH_MAX_PDFS} PDFs por mensagem.`);
        continue;
      }
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${next.length}`,
        file,
        preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      });
    }
    setFiles(next);
  };
  const removeFile = (id: string) => {
    setFiles((cur) => {
      cur.filter((f) => f.id === id).forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
      return cur.filter((f) => f.id !== id);
    });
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
  const prependHeight = useRef<number | null>(null);
  // `undefined` = ainda não pediu nenhuma página antiga: o cursor é o da primeira página.
  const nextCursor = older.cursor === undefined ? (postsQuery.data?.meta.next_cursor ?? null) : older.cursor;
  const loadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await listCampaignGroupPosts(campaignId, group.id, { per_page: 40, cursor: nextCursor });
      prependHeight.current = feedRef.current?.scrollHeight ?? null;
      setOlder((prev) => ({ posts: [...prev.posts, ...page.data], cursor: page.meta.next_cursor }));
    } catch (error) {
      setOlderError(error instanceof Error ? error.message : "Não foi possível carregar as mensagens anteriores.");
    } finally {
      setLoadingOlder(false);
    }
  };
  const posts = useMemo(() => {
    const seen = new Set<string>();
    return [...(postsQuery.data?.data ?? []), ...older.posts].filter((post) => (seen.has(post.id) ? false : (seen.add(post.id), true)));
  }, [postsQuery.data, older.posts]);
  // "As minhas" (do lado direito): as de quem está logado; sem o id da mensagem, cai na origem das publicações antigas.
  const me = queryClient.getQueryData<{ id?: number | string }>(["get-current-user"]);
  const isMine = (post: { author_id?: string; origin: string }) =>
    post.author_id !== undefined && me?.id !== undefined ? post.author_id === String(me.id) : post.origin === "backoffice";
  // A API devolve do mais novo para o mais antigo; o chat lê de cima para baixo, com a última mensagem embaixo.
  const chat = useMemo(
    () => [...posts].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()),
    [posts],
  );
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    if (prependHeight.current !== null) {
      // Chegaram mensagens ANTIGAS no topo: mantém na tela o que a pessoa estava lendo em vez de pular para o fim.
      feed.scrollTop += feed.scrollHeight - prependHeight.current;
      prependHeight.current = null;
      return;
    }
    feed.scrollTo({ top: feed.scrollHeight });
  }, [chat.length]);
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
  const pctIn = allTotal ? Math.min(100, Math.round((joinedCount / allTotal) * 100)) : 0;
  const missing = allTotal !== undefined ? Math.max(0, allTotal - joinedCount) : undefined;

  const initials = group.name;
  const logo = (size: number) =>
    group.cover_url ? <img src={getUploadUrl(group.cover_url)} alt="" /> : <Av name={initials} size={size} />;
  return (
    <div className="pv">
      <div className="gcm">
        <section className="gcard" data-view={view} aria-label={`Resumo do grupo ${group.name}`}>
          <div className="gv gv-sum" inert={view !== "sum"}>
            <div className="gcard-top" style={{ ["--i" as string]: 0 }}>
              <span className="gcard-lg">{logo(64)}</span>
              <div className="gcard-id">
                <h3 title={group.name}>{group.name}</h3>
                <small>Grupo privado da campanha</small>
              </div>
            </div>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={handleCoverSelect}
            />
            {group.description ? (
              <p className="gdesc" style={{ ["--i" as string]: 1 }}>
                {group.description}
              </p>
            ) : null}

            <div className="gsum" style={{ ["--i" as string]: 2 }}>
              <div className="gsum-n">
                <b>
                  <CountUp value={joinedCount} />
                </b>
                <span>{allTotal !== undefined ? `de ${allTotal} participantes no grupo` : "no grupo"}</span>
                {allTotal ? <em>{pctIn}%</em> : null}
              </div>
              <div
                className="gsum-bar"
                role="progressbar"
                aria-label="Participantes que já entraram no grupo"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pctIn}
              >
                <i style={{ width: `${pctIn}%` }} />
              </div>
            </div>

            <div className="gtiles" style={{ ["--i" as string]: 3 }}>
              <div className="gtile">
                <small>Faltam entrar</small>
                <b>{missing === undefined ? "—" : <CountUp value={missing} />}</b>
              </div>
              <div className="gtile">
                <small>Entrada</small>
                <b className={autoJoin || autoJoinOnApplication ? "on" : ""}>
                  <i aria-hidden="true" />
                  {entryLabel}
                </b>
              </div>
            </div>

            <div className="gcard-act" style={{ ["--i" as string]: 4 }}>
              <button type="button" className="gview" onClick={() => setView("part")}>
                <I n="users" cls="sm" />
                <span>Ver participantes</span>
                <I n="chev" cls="sm" />
              </button>
              {canWrite ? (
                <button type="button" className="gadd" onClick={openAdd} aria-label="Adicionar participantes ao grupo">
                  <I n="plus" cls="sm" />
                  Adicionar
                </button>
              ) : null}
              <div className={`cfw bcd-menu gcard-menu${menuOpen ? " open" : ""}`} ref={menuRef}>
                <button
                  type="button"
                  className="bcd-dots"
                  aria-label={`Configurar o grupo ${group.name}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <I n="more" />
                </button>
                {menuOpen ? (
                  <div className="cfm right gm" role="menu">
                    <p className="gm-h">Entrada: {entryLabel.toLowerCase()}</p>
                    {canWrite ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="gm-it"
                        onClick={() => {
                          setMenuOpen(false);
                          setEditing(true);
                        }}
                      >
                        <I n="gear" cls="sm" />
                        Editar grupo
                      </button>
                    ) : null}
                    <hr />
                    <button
                      type="button"
                      role="menuitem"
                      className="gm-it"
                      onClick={() => {
                        setMenuOpen(false);
                        void copyLink();
                      }}
                    >
                      <I n="link" cls="sm" />
                      Copiar link do convite
                    </button>
                    {canWrite ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="gm-it"
                        disabled={coverMutation.isPending}
                        onClick={() => {
                          setMenuOpen(false);
                          coverInputRef.current?.click();
                        }}
                      >
                        <I n="image" cls="sm" />
                        {coverMutation.isPending ? "Enviando capa…" : group.cover_url ? "Alterar capa" : "Adicionar capa"}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="gv gv-part" inert={view !== "part"} id={`gpart-${group.id}`}>
            <header className="gpv-h">
              <button type="button" className="gpv-back" onClick={() => setView("sum")} aria-label="Voltar ao resumo do grupo">
                <I n="chevl" cls="sm" />
              </button>
              <div>
                <b>Participantes</b>
                <small>
                  {joinedCount} no grupo{allTotal !== undefined ? ` · ${allTotal} participantes` : ""}
                </small>
              </div>
            </header>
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
          </div>
        </section>

        <section
          className={`gchat${dragging ? " drag" : ""}`}
          aria-label={`Chat do grupo ${group.name}`}
          onDragOver={(event) => {
            if (!canWrite) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
          }}
          onDrop={(event) => {
            if (!canWrite) return;
            event.preventDefault();
            setDragging(false);
            addFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <header className="gchat-h">
            <span className="gchat-lg">{logo(40)}</span>
            <div>
              <b title={group.name}>{group.name}</b>
              <small>
                {group.members_count} participante{group.members_count === 1 ? "" : "s"} · o que você enviar chega a todos
              </small>
            </div>
          </header>

          <div
            className="gchat-feed"
            ref={feedRef}
            role="log"
            aria-live="polite"
            aria-label="Mensagens do grupo"
            onScroll={(event) => {
              // Chegou ao topo: carrega as mensagens anteriores sem a pessoa precisar clicar.
              if (event.currentTarget.scrollTop < 40 && nextCursor && !loadingOlder && !olderError) void loadOlder();
            }}
          >
            {nextCursor || olderError ? (
              <div className="gchat-more">
                <button type="button" disabled={loadingOlder} onClick={() => void loadOlder()}>
                  {loadingOlder ? "Carregando…" : olderError ? "Tentar de novo" : "Carregar mensagens anteriores"}
                </button>
                {olderError ? <small role="alert">{olderError}</small> : null}
              </div>
            ) : chat.length > 0 ? (
              <p className="gchat-start">Início da conversa</p>
            ) : null}
            {postsQuery.isLoading ? (
              <p className="gchat-st">Carregando mensagens…</p>
            ) : postsQuery.error ? (
              <p className="gchat-st">{(postsQuery.error as Error).message}</p>
            ) : chat.length === 0 ? (
              <div className="gchat-empty">
                <span>
                  <I n="msg" />
                </span>
                <b>Nenhuma mensagem ainda</b>
                <small>Avisos, regras, fotos e PDFs que você enviar aqui chegam a todos os participantes do grupo.</small>
              </div>
            ) : (
              chat.map((post, i) => {
                const day = chatDay(post.created_at);
                const newDay = i === 0 || chatDay(chat[i - 1].created_at) !== day;
                const hasMedia = Boolean(post.image_url) || post.attachments.length > 0;
                return (
                  <div key={post.id} className="gmsg-w">
                    {newDay ? <p className="gday">{day}</p> : null}
                    <div className={`gmsg${isMine(post) ? " mine" : ""}`}>
                      <div className={`gmsg-b${hasMedia ? " has-att" : ""}`}>
                        {hasMedia ? (
                          <div className={`gatt n${post.image_url ? 1 : 2}`}>
                            {post.image_url ? <PhotoView url={post.image_url} /> : null}
                            {post.attachments.map((url, n) => (
                              <PdfView key={url} url={url} index={n + 1} total={post.attachments.length} />
                            ))}
                          </div>
                        ) : null}
                        {post.content ? <div className="gmsg-t">{renderChatContent(post.content)}</div> : null}
                      </div>
                      <small title={formatPostDate(post.created_at)}>
                        {post.author_name} · {chatTime(post.created_at)}
                        {isMine(post) ? " · Você" : ""}
                      </small>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {canWrite ? (
            <form
              className="gchat-c"
              onSubmit={(event) => {
                event.preventDefault();
                submitPost();
              }}
            >
              {files.length > 0 ? (
                <ul className="gtray" aria-label="Arquivos a enviar">
                  {files.map((f) => (
                    <li key={f.id} className={f.preview ? "img" : "pdf"}>
                      {f.preview ? <img src={f.preview} alt="" /> : <I n="file" />}
                      {!f.preview ? (
                        <span>
                          <b title={f.file.name}>{f.file.name}</b>
                          <small>PDF · {formatBytes(f.file.size)}</small>
                        </span>
                      ) : null}
                      <button type="button" aria-label={`Remover ${f.file.name}`} disabled={postMutation.isPending} onClick={() => removeFile(f.id)}>
                        <I n="x" cls="sm" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="gchat-r">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ATTACH_TYPES.join(",")}
                  style={{ display: "none" }}
                  onChange={(event) => {
                    addFiles(Array.from(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
                <button
                  type="button"
                  className="gclip"
                  aria-label="Anexar fotos ou PDFs"
                  title="Anexar fotos ou PDFs"
                  disabled={postMutation.isPending || files.length >= ATTACH_MAX_PDFS + 1}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <I n="paperclip" cls="sm" />
                </button>
                <textarea
                  rows={1}
                  maxLength={2000}
                  value={postDraft}
                  aria-label="Mensagem para o grupo"
                  placeholder={files.length > 0 ? "Legenda (opcional)…" : "Escreva uma mensagem, aviso ou link HTTPS…"}
                  onChange={(event) => setPostDraft(event.target.value)}
                  onInput={(event) => {
                    const el = event.currentTarget;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
                  }}
                  onPaste={(event) => {
                    const pasted = Array.from(event.clipboardData.files);
                    if (pasted.length > 0) {
                      event.preventDefault();
                      addFiles(pasted);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      submitPost();
                    }
                  }}
                />
                <button type="submit" className="gsend" aria-label="Enviar mensagem" disabled={!canSend}>
                  {postMutation.isPending ? <span className="gspin" aria-hidden="true" /> : <I n="send" cls="sm" />}
                </button>
              </div>
            </form>
          ) : (
            <p className="gchat-ro">Só quem gerencia a campanha envia mensagens ao grupo.</p>
          )}
          {dragging ? (
            <div className="gdrop" aria-hidden="true">
              <I n="paperclip" />
              <b>Solte para anexar</b>
              <small>1 foto (JPG, PNG, WebP) e até 3 PDFs, 10 MB cada</small>
            </div>
          ) : null}
        </section>
      </div>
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

interface PendingFile {
  id: string;
  file: File;
  preview?: string;
}

const ATTACH_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const ATTACH_MAX_BYTES = 10 * 1024 * 1024;
/** Uma foto e até 3 PDFs por mensagem (o post guarda uma imagem e uma lista de PDFs). */
const ATTACH_MAX_PDFS = 3;

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Foto da mensagem (abre grande em outra aba). */
function PhotoView({ url }: { url: string }) {
  const href = getUploadUrl(url) ?? url;
  return (
    <a className="gatt-i" href={href} target="_blank" rel="noopener noreferrer" aria-label="Abrir foto">
      <img src={href} alt="Foto enviada ao grupo" loading="lazy" />
    </a>
  );
}

/** PDF como cartão (abre em outra aba). O storage guarda o arquivo com UUID, então o cartão usa um título genérico. */
function PdfView({ url, index, total }: { url: string; index: number; total: number }) {
  const href = getUploadUrl(url) ?? url;
  return (
    <a className="gatt-f" href={href} target="_blank" rel="noopener noreferrer">
      <span aria-hidden="true">
        <I n="file" />
      </span>
      <span>
        <b>{total > 1 ? `Documento ${index}` : "Documento"}</b>
        <small>PDF · toque para abrir</small>
      </span>
    </a>
  );
}

const chatTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

/** "Hoje", "Ontem" ou a data, para separar os dias no chat. */
function chatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** Texto da mensagem com os links https clicáveis (abrem em outra aba, sem repassar a origem). */
function renderChatContent(text: string) {
  return text.split(/(https:\/\/[^\s<]+)/g).map((part, i) =>
    /^https:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/** Data + hora da publicação (pt-BR). */
function formatPostDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
