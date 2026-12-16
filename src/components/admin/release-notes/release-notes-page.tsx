import { useMemo, useState } from "react";

import {
  AdminActionMenu,
  AdminBadge,
  AdminConfirmDialog,
  AdminPage,
  AdminPageHeader,
  AdminTable,
  adminErrorMessage,
  adminToast,
  type AdminActionMenuItem,
  type AdminBadgeTone,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminCapabilities } from "@/hooks/admin/use-admin-team";
import { useReleaseNoteMutations, useReleaseNotes } from "@/hooks/admin/use-admin-release-notes";
import { formatDateTime, formatInt } from "@/lib/admin/format";
import { canPublish, RELEASE_NOTE_STATUS_LABEL } from "@/lib/admin/release-note-form";
import type { ReleaseNote, ReleaseNoteStatus } from "@/shared/release-notes.types";

import { ReleaseNoteDialog } from "./release-note-dialog";

import "@/styles/admin-release-notes.css";

const STATUS_TONE: Record<ReleaseNoteStatus, AdminBadgeTone> = { draft: "muted", published: "brand" };

/**
 * Novidades do app (`/admin/novidades`): a tela "O que mudou" que o app abre sozinho na primeira vez
 * depois de atualizar.
 *
 * O aparelho guarda o que já mostrou, e a API não registra quem leu. Por isso editar ou despublicar
 * **não alcança quem já viu** — e é isso que os textos de confirmação dizem, em vez de prometerem
 * que a mudança some do app.
 */
export function AdminReleaseNotesPage() {
  const query = useReleaseNotes();
  const { publish, unpublish, remove } = useReleaseNoteMutations();
  const capabilities = useAdminCapabilities();
  // Publicar novidade é falar com todo mundo que usa o app, e não há chave de permissão para isto:
  // `isAdmin` sozinho, como a fila de Denúncias faz pelo mesmo motivo. Isto só decide o que aparece;
  // a API confere de novo.
  const canManage = capabilities.isAdmin;

  const [form, setForm] = useState<{ note?: ReleaseNote } | null>(null);
  const [publishing, setPublishing] = useState<ReleaseNote | null>(null);
  const [unpublishing, setUnpublishing] = useState<ReleaseNote | null>(null);
  const [deleting, setDeleting] = useState<ReleaseNote | null>(null);
  const [actionError, setActionError] = useState<string | undefined>();

  const rows = useMemo(() => query.data ?? [], [query.data]);

  const columns: AdminTableColumn<ReleaseNote>[] = [
    {
      key: "version",
      header: "Versão",
      width: "minmax(180px, 1.6fr)",
      primary: true,
      cell: (note) => (
        <span className="adm-rn-cell">
          <b>{note.version}</b>
          {note.title ? <small>{note.title}</small> : null}
        </span>
      ),
    },
    {
      key: "items",
      header: "Novidades",
      width: "100px",
      align: "right",
      hideBelow: "sm",
      nowrap: true,
      cell: (note) => formatInt(note.items.length),
    },
    {
      key: "status",
      header: "Situação",
      width: "130px",
      cell: (note) => <AdminBadge tone={STATUS_TONE[note.status] ?? "muted"}>{RELEASE_NOTE_STATUS_LABEL[note.status] ?? note.status}</AdminBadge>,
    },
    {
      key: "published_at",
      header: "Publicada em",
      width: "minmax(150px, 1fr)",
      hideBelow: "md",
      // A API não limpa `published_at` ao despublicar — é o registro de quando esteve no ar. Lemos o
      // status primeiro: senão uma linha "Rascunho" mostraria data de publicação.
      cell: (note) => (note.status === "published" && note.published_at ? formatDateTime(note.published_at) : "—"),
    },
  ];

  const agir = async (o_que: "publish" | "unpublish" | "remove", note: ReleaseNote) => {
    setActionError(undefined);
    try {
      if (o_que === "publish") {
        await publish.mutateAsync(note.id);
        adminToast.success("Versão publicada.");
        setPublishing(null);
      } else if (o_que === "unpublish") {
        await unpublish.mutateAsync(note.id);
        adminToast.success("Versão despublicada.");
        setUnpublishing(null);
      } else {
        await remove.mutateAsync(note.id);
        adminToast.success("Versão excluída.");
        setDeleting(null);
      }
    } catch (failure) {
      const padrao = {
        publish: "Não foi possível publicar a versão.",
        unpublish: "Não foi possível despublicar a versão.",
        remove: "Não foi possível excluir a versão.",
      }[o_que];
      setActionError(adminErrorMessage(failure, padrao));
    }
  };

  const acoes = (note: ReleaseNote): AdminActionMenuItem[] => {
    const menu: AdminActionMenuItem[] = [{ id: "edit", label: "Editar", onSelect: () => setForm({ note }) }];
    if (note.status === "draft") {
      // A API recusa publicar versão sem novidade; aqui a ação nem fica disponível.
      menu.push({
        id: "publish",
        label: "Publicar",
        disabled: !canPublish(note),
        // A peça pede o porquê: item desabilitado sem motivo é item morto.
        disabledReason: canPublish(note) ? undefined : "Escreva pelo menos uma novidade antes.",
        onSelect: () => (setActionError(undefined), setPublishing(note)),
      });
    } else {
      // Despublicar volta atrás (a própria tela oferece Publicar de novo), e a casa escreveu a regra
      // nas playlists: "o tom vermelho é de coisa que não volta". A consequência dura está no texto.
      menu.push({ id: "unpublish", label: "Despublicar", onSelect: () => (setActionError(undefined), setUnpublishing(note)) });
    }
    // Excluir fica sempre na lista, como nos 4 da família. Numa versão publicada ele não some: fica
    // desabilitado dizendo o caminho, para ninguém apagar sem perceber o que o app está mostrando.
    // (A API permite excluir publicada; a regra é desta tela, e a tela diz qual é.)
    menu.push({
      id: "delete",
      label: "Excluir",
      tone: "danger",
      disabled: note.status === "published",
      disabledReason: note.status === "published" ? "Despublique a versão antes de excluir." : undefined,
      onSelect: () => (setActionError(undefined), setDeleting(note)),
    });
    return menu;
  };

  return (
    <AdminPage>
      <AdminPageHeader
        title="Novidades do app"
        subtitle="O “o que mudou” que o app abre uma vez, na primeira abertura depois de atualizar."
        actions={
          canManage ? (
            <button type="button" className="btn" onClick={() => setForm({})}>
              <I n="plus" cls="sm" />
              Nova versão
            </button>
          ) : undefined
        }
      />

      {!canManage && (
        <p className="adm-rn-note">
          <I n="lock" cls="sm" />
          <span>O seu papel na equipe só permite acompanhar as novidades: quem cadastra e publica é o administrador da plataforma.</span>
        </p>
      )}

      <AdminTable
        caption="Versões com novidades"
        columns={columns}
        rows={query.data ? rows : undefined}
        rowKey={(note) => note.id}
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isRefetching}
        empty={{
          title: "Nenhuma versão cadastrada ainda",
          description: "Use “Nova versão” para escrever o que mudou no app.",
        }}
        rowActions={canManage ? (note) => <AdminActionMenu items={acoes(note)} iconOnly variant="ghost" ariaLabel={`Ações de “${note.version}”`} /> : undefined}
      />

      {form ? <ReleaseNoteDialog note={form.note} onClose={() => setForm(null)} /> : null}

      <AdminConfirmDialog
        open={publishing !== null}
        tone="neutral"
        eyebrow={publishing ? `Versão · ${publishing.version}` : undefined}
        title="Publicar esta versão?"
        description={
          publishing
            ? `Quem abrir o app depois de atualizar vai ver estas ${publishing.items.length} novidades. Cada pessoa vê uma vez.`
            : undefined
        }
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Publicar versão"
        pending={publish.isPending}
        pendingLabel="Publicando…"
        error={actionError}
        onConfirm={() => void (publishing && agir("publish", publishing))}
        onClose={() => setPublishing(null)}
      />

      <AdminConfirmDialog
        open={unpublishing !== null}
        tone="neutral"
        eyebrow={unpublishing ? `Versão · ${unpublishing.version}` : undefined}
        title="Despublicar esta versão?"
        // A verdade, e não a frase que vem à cabeça: quem já viu, já viu. O app guarda no aparelho o
        // que mostrou, então despublicar só alcança quem ainda não abriu.
        description="Ela some para quem ainda não viu. Quem já abriu o app depois de atualizar já leu, e isso não volta atrás."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Despublicar versão"
        pending={unpublish.isPending}
        pendingLabel="Despublicando…"
        error={actionError}
        onConfirm={() => void (unpublishing && agir("unpublish", unpublishing))}
        onClose={() => setUnpublishing(null)}
      />

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Versão · ${deleting.version}` : undefined}
        title="Excluir esta versão?"
        description="O rascunho e as novidades escritas nele somem. Não dá para desfazer."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir versão"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={actionError}
        onConfirm={() => void (deleting && agir("remove", deleting))}
        onClose={() => setDeleting(null)}
      />
    </AdminPage>
  );
}
