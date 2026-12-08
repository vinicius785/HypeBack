import { useEffect, useId, useMemo, useState } from "react";

import {
  AdminBadge,
  AdminConfirmDialog,
  AdminDrawer,
  AdminPager,
  AdminSegmentedControl,
  AdminTable,
  adminErrorMessage,
  adminToast,
  type AdminTableColumn,
} from "@/components/admin/platform";
import { I } from "@/components/prototype/ui";
import { useAdminCapabilities } from "@/hooks/admin/use-admin-team";
import { useCouponMutations, useCoupons } from "@/hooks/admin/use-admin-coupons";
import { formatDateTime, formatInt } from "@/lib/admin/format";
import { COUPON_IMPORT_MAX, readCouponList, type CouponCode, type CouponStatus } from "@/shared/coupons.types";
import type { MarketItem } from "@/shared/marketplace.types";

import { COUPON_FILTER_OPTIONS, COUPON_MASK, COUPON_STATUS_LABEL, COUPON_STATUS_TONE, couponCount, couponLine } from "./coupon-format";

import "@/styles/admin-hype-points.css";

const PER_PAGE = 20;

/**
 * Estoque de códigos de um item (menu do item → "Códigos"). Cada resgate consome um código disponível; quando
 * acabam, ninguém mais resgata o item. Código usado fica no estoque, como comprovante, e não pode ser excluído.
 *
 * Quem lê um código pode usá-lo, então a lista é só do administrador da plataforma — o mesmo critério do endereço
 * do criador na fila de pedidos. Isto só decide o que aparece: a API é quem precisa recusar a leitura.
 * Pelo mesmo motivo o código fica mascarado e só aparece sob clique (decisão de 04/12): a tela de estoque costuma
 * ficar aberta com gente em volta, e um código à mostra já é o benefício entregue. Escondido ele não mostra
 * pedaço nenhum, então uma linha só se distingue da outra pela posição na lista — é ela que nomeia os botões.
 * A API ainda não tem as rotas: o estoque usa dados de exemplo.
 */
export function CouponDrawer({ item, onClose }: { item: MarketItem | null; onClose: () => void }) {
  const capabilities = useAdminCapabilities();
  // `isAdmin` sozinho, como as outras telas do Admin: o hook só responde `true` depois de saber o papel.
  const canManage = capabilities.isAdmin;

  const [status, setStatus] = useState<CouponStatus | "all">("all");
  const [page, setPage] = useState(1);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<{ coupon: CouponCode; position: number } | null>(null);
  const [shown, setShown] = useState<Set<string>>(() => new Set());
  // O código aparecendo é uma mudança silenciosa no meio da tabela: quem usa leitor de tela precisa ouvir.
  const [announced, setAnnounced] = useState("");
  const [deleteError, setDeleteError] = useState<string | undefined>();

  // Abrir outro item recomeça do zero: a página e o filtro são do item que estava aberto.
  useEffect(() => {
    setPage(1);
    setStatus("all");
    setShown(new Set());
    setAnnounced("");
  }, [item?.id]);

  const itemId = item?.id ?? "";
  const list = useCoupons({ item_id: itemId, status, page, per_page: PER_PAGE }, !!item && canManage);
  const { remove } = useCouponMutations(itemId);
  const meta = list.data?.meta;
  // `available` e `used` são do item inteiro; `total` é da consulta filtrada. O aviso olha o item, não o filtro.
  const emptyStock = meta ? meta.available === 0 && meta.available + meta.used > 0 : false;

  // A linha da página 2 não é "a linha 1": o nome do botão conta a lista inteira, pelo tamanho de página que a
  // API devolveu — é o mesmo número que o `AdminPager` usa para contar.
  const position = (index: number) => ((meta?.page ?? page) - 1) * (meta?.per_page ?? PER_PAGE) + index + 1;

  // Mesmo caminho do código de recuperação da Equipe (`admin/team/staff-recovery-dialogs.tsx`):
  // `navigator.clipboard` e um aviso curto. Sem área de transferência, sobra mostrar e copiar à mão.
  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      adminToast.success("Código copiado");
    } catch {
      adminToast.error("Não foi possível copiar. Use “Mostrar” e copie o código à mão.");
    }
  };

  const columns: AdminTableColumn<CouponCode>[] = [
    {
      key: "code",
      header: "Código",
      width: "minmax(0, 2fr)",
      primary: true,
      cell: (coupon, index) => {
        // Os botões se repetem em todas as linhas: o nome diz de qual código se trata. Copiar não precisa de
        // revelar — quem vai colar o código no lugar certo não precisa lê-lo na tela; por isso ele tem rótulo
        // escrito como o de mostrar, e não um ícone que no toque não diz o que é.
        // Sem `aria-pressed`: o verbo do botão já troca ("Mostrar"/"Ocultar"), e os dois juntos se contradizem
        // ("Ocultar … pressionado"). Quem anuncia a mudança é a região `status` abaixo da tabela.
        const open = shown.has(coupon.id);
        const line = couponLine(position(index));
        const name = `da ${line}`;
        return (
          <span className="adm-hp-cp-code-cell">
            <code className="adm-hp-cp-code" data-masked={open ? undefined : "true"}>
              {open ? coupon.code : COUPON_MASK}
            </code>
            <small className="adm-hp-cp-line">{line}</small>
            <button
              type="button"
              className="btn out adm-btn-sm"
              aria-label={`${open ? "Ocultar" : "Mostrar"} o código ${name}`}
              onClick={() => {
                setShown((current) => {
                  const next = new Set(current);
                  if (open) next.delete(coupon.id);
                  else next.add(coupon.id);
                  return next;
                });
                setAnnounced(open ? `Código ${name} escondido.` : `Código ${name} à mostra.`);
              }}
            >
              {open ? "Ocultar" : "Mostrar"}
            </button>
            <button type="button" className="btn out adm-btn-sm" aria-label={`Copiar o código ${name}`} onClick={() => void copyCode(coupon.code)}>
              <I n="copy" cls="sm" /> Copiar
            </button>
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      width: "120px",
      cell: (coupon) => <AdminBadge tone={COUPON_STATUS_TONE[coupon.status]}>{COUPON_STATUS_LABEL[coupon.status]}</AdminBadge>,
    },
    {
      key: "used",
      header: "Quem resgatou",
      width: "minmax(0, 1.4fr)",
      hideBelow: "sm",
      cell: (coupon) =>
        coupon.used_by ? (
          <span className="adm-hp-cell">
            <b>{coupon.used_by.name}</b>
            <small>{coupon.used_at ? formatDateTime(coupon.used_at) : ""}</small>
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "actions",
      header: "",
      headerLabel: "Ações",
      mobileLabel: "",
      width: "110px",
      cell: (coupon, index) =>
        coupon.status === "available" ? (
          <div className="adm-hp-cp-act">
            <button
              type="button"
              className="btn out adm-btn-sm"
              aria-label={`Excluir o código da ${couponLine(position(index))}`}
              onClick={() => {
                setDeleteError(undefined);
                setDeleting({ coupon, position: position(index) });
              }}
            >
              Excluir
            </button>
          </div>
        ) : null,
    },
  ];

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      await remove.mutateAsync(deleting.coupon.id);
      adminToast.success("Código excluído.");
      setDeleting(null);
    } catch (failure) {
      setDeleteError(adminErrorMessage(failure, "Não foi possível excluir o código. Tente novamente."));
    }
  };

  return (
    <>
      <AdminDrawer
        open={!!item}
        onClose={onClose}
        title={item ? `Códigos de “${item.title}”` : "Códigos"}
        description={
          canManage
            ? "O criador recebe um destes códigos ao resgatar o item. O código só aparece quando você clica em “Mostrar”."
            : "O criador recebe um destes códigos ao resgatar o item."
        }
        size="lg"
        footer={
          canManage ? (
            <>
              <button type="button" className="btn out" onClick={onClose}>
                Fechar
              </button>
              <button type="button" className="btn" onClick={() => setImporting(true)}>
                Importar códigos
              </button>
            </>
          ) : (
            <button type="button" className="btn out" onClick={onClose}>
              Fechar
            </button>
          )
        }
      >
        {!canManage ? (
          <p className="adm-hp-ord-hidden">
            O código vale como o próprio benefício: quem o lê pode usá-lo. Só o administrador da plataforma vê o estoque.
          </p>
        ) : (
          <>
            <div className="adm-hp-cp-top">
              <p className="adm-hp-cp-counts">
                <AdminBadge tone={emptyStock ? "bad" : "ok"}>{meta ? couponCount(meta.available, "available") : "—"}</AdminBadge>
                <AdminBadge tone="muted">{meta ? couponCount(meta.used, "used") : "—"}</AdminBadge>
              </p>
              <AdminSegmentedControl
                options={COUPON_FILTER_OPTIONS}
                value={status}
                onChange={(value) => {
                  setStatus(value as CouponStatus | "all");
                  setPage(1);
                }}
                ariaLabel="Quais códigos mostrar"
              />
            </div>

            {emptyStock ? (
              <p className="adm-hp-cp-warn" role="status">
                Acabaram os códigos: enquanto não entrar outro, ninguém consegue resgatar este item.
              </p>
            ) : null}

            <span className="adm-sr" role="status">
              {announced}
            </span>

            <AdminTable
              caption="Códigos de cupom do item"
              columns={columns}
              rows={list.data?.data}
              rowKey={(coupon) => coupon.id}
              loading={list.isLoading}
              refreshing={list.isFetching && !list.isLoading}
              error={list.error}
              onRetry={() => void list.refetch()}
              retrying={list.isFetching}
              empty={
                status === "all"
                  ? { title: "Nenhum código ainda", description: "Use “Importar códigos” para colar a lista que a marca mandou." }
                  : { title: "Nenhum código neste estado", description: "Troque o filtro para ver os outros." }
              }
              footer={meta ? <AdminPager page={meta.page} perPage={meta.per_page} total={meta.total} onPageChange={setPage} disabled={list.isFetching} /> : undefined}
            />
          </>
        )}
      </AdminDrawer>

      {item && importing && <CouponImportDialog item={item} onClose={() => setImporting(false)} />}

      <AdminConfirmDialog
        open={deleting !== null}
        tone="danger"
        eyebrow={deleting ? `Código · ${COUPON_MASK} · ${couponLine(deleting.position)}` : undefined}
        title="Excluir este código?"
        description="Ele sai do estoque e ninguém mais recebe este código. Código já entregue a um criador não pode ser excluído."
        reason={false}
        cancelLabel="Voltar"
        confirmLabel="Excluir código"
        pending={remove.isPending}
        pendingLabel="Excluindo…"
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

/** Colar a lista de códigos: um por linha, ou separados por vírgula. Repetido é ignorado, não é erro. */
function CouponImportDialog({ item, onClose }: { item: MarketItem; onClose: () => void }) {
  const { importCodes } = useCouponMutations(item.id);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const footId = useId();

  const { codes, repeated } = useMemo(() => readCouponList(raw), [raw]);
  const tooMany = codes.length > COUPON_IMPORT_MAX;

  const run = async () => {
    setError(null);
    try {
      const result = await importCodes.mutateAsync(codes);
      const ignored = result.duplicated.length;
      const added = `${formatInt(result.added)} ${result.added === 1 ? "código adicionado" : "códigos adicionados"}`;
      adminToast.success(ignored === 0 ? `${added}.` : `${added}; ${formatInt(ignored)} já estavam no estoque.`);
      onClose();
    } catch (failure) {
      setError(adminErrorMessage(failure, "Não foi possível importar os códigos. Tente novamente."));
    }
  };

  const foot = tooMany
    ? `São no máximo ${formatInt(COUPON_IMPORT_MAX)} códigos de uma vez.`
    : `${formatInt(codes.length)} ${codes.length === 1 ? "código" : "códigos"} para importar${repeated > 0 ? `; ${formatInt(repeated)} ${repeated === 1 ? "repetido na lista foi ignorado" : "repetidos na lista foram ignorados"}` : ""}.`;

  return (
    <AdminConfirmDialog
      open
      tone="neutral"
      eyebrow={`Item · ${item.title}`}
      title="Importar códigos"
      description="Cole um código por linha, ou separados por vírgula. Maiúsculas e minúsculas são mantidas como a marca mandou."
      reason={false}
      cancelLabel="Voltar"
      confirmLabel={codes.length > 0 ? `Importar ${formatInt(codes.length)} ${codes.length === 1 ? "código" : "códigos"}` : "Importar"}
      confirmDisabled={codes.length === 0 || tooMany}
      dirty={raw.length > 0}
      pending={importCodes.isPending}
      pendingLabel="Importando…"
      error={error}
      onConfirm={() => void run()}
      onClose={onClose}
    >
      <div className="adm-field">
        <label htmlFor={fieldId}>Códigos</label>
        <textarea
          id={fieldId}
          className="adm-input"
          data-adm-autofocus
          rows={8}
          placeholder={"PRO7DIAS-A1B2\nPRO7DIAS-C3D4"}
          value={raw}
          readOnly={importCodes.isPending}
          spellCheck={false}
          aria-invalid={tooMany ? true : undefined}
          aria-describedby={footId}
          onChange={(event) => setRaw(event.target.value)}
        />
        <div className="adm-field-foot">
          <span id={footId} data-error={tooMany ? "true" : undefined}>
            {foot}
          </span>
        </div>
      </div>
    </AdminConfirmDialog>
  );
}
