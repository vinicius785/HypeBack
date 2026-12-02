import { toast } from "sonner";

import { Icon } from "@/components/ui/icon";
import { expiryLabel } from "@/components/workspace-invites/my-invites";
import { useAcceptPlatformInvite, useDeclinePlatformInvite, useMyPlatformInvites } from "@/hooks/use-platform-invites";
import { describePlatformInviteError, type MyPlatformInvite } from "@/shared/services/platform-invites";

/** Depois de aceitar a conta ganha o papel: recarrega o app já no Admin (o `GET /me` volta com o papel novo). */
function openAdmin() {
  window.location.assign(`${import.meta.env.BASE_URL}admin/dashboard`);
}

function PlatformInviteRow({ invite }: { invite: MyPlatformInvite }) {
  const accept = useAcceptPlatformInvite();
  const decline = useDeclinePlatformInvite();
  const busy = accept.isPending || decline.isPending;
  const expiry = expiryLabel(invite.expiresAt);
  const detail = [invite.invitedByName ? `Convidado por ${invite.invitedByName}` : "Convite da equipe Hype", expiry].filter(Boolean).join(" · ");

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-neutral-950 text-white" aria-hidden>
        <Icon name="ShieldCheck" size={20} color="currentColor" />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-[15px] font-semibold tracking-[-0.02em] text-neutral-950">Equipe da plataforma · {invite.roleLabel}</p>
        <p className="text-[13px] text-neutral-500">{detail}</p>
        {invite.roleDescription ? <p className="mt-0.5 text-[13px] text-neutral-500">{invite.roleDescription}</p> : null}
        {!invite.canAccept ? (
          <p className="mt-1 text-[13px] font-medium text-neutral-950">Confirme o e-mail da sua conta para poder aceitar.</p>
        ) : null}
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          disabled={busy}
          aria-label="Recusar convite da equipe da plataforma"
          onClick={() =>
            decline.mutate(invite.id, {
              onSuccess: () => toast.success("Convite recusado."),
              onError: (e) => toast.error(describePlatformInviteError(e)),
            })
          }
          className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-neutral-100 px-5 text-sm font-bold text-neutral-950 transition-colors hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Recusar
        </button>
        <button
          type="button"
          disabled={busy || !invite.canAccept}
          aria-label="Aceitar convite da equipe da plataforma"
          onClick={() =>
            accept.mutate(invite.id, {
              onSuccess: () => {
                toast.success("Você entrou na equipe da plataforma.");
                openAdmin();
              },
              onError: (e) => toast.error(describePlatformInviteError(e)),
            })
          }
          className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-neutral-950 px-5 text-sm font-bold text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Icon name="Check" size={16} color="currentColor" />
          Aceitar
        </button>
      </div>
    </li>
  );
}

/** Convites para a equipe da plataforma, com aceitar e recusar. Sem convites, não renderiza nada. */
export function PlatformInviteCard() {
  const { data: invites = [] } = useMyPlatformInvites();
  if (invites.length === 0) return null;
  return (
    <section aria-label="Convite para a equipe da plataforma" className="mb-4 rounded-[22px] bg-white px-5 py-3">
      <h2 className="text-[15px] font-semibold tracking-[-0.03em] text-neutral-950">
        {invites.length === 1 ? "Você foi convidado(a) para a equipe da plataforma" : `Você tem ${invites.length} convites da equipe da plataforma`}
      </h2>
      <ul className="divide-y divide-neutral-100">
        {invites.map((invite) => (
          <PlatformInviteRow key={invite.id} invite={invite} />
        ))}
      </ul>
    </section>
  );
}
