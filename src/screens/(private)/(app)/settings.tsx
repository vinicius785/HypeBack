import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useBlocker, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { useAuth } from "@/contexts/auth-context";
import { useWorkspaceContext } from "@/contexts/workspace-context";
import { getUploadUrl } from "@/lib/utils/api";
import { clearClientSession } from "@/lib/utils/session";
import { formatPhoneNumber } from "@/lib/utils/format";
import { logout } from "@/shared/services/auth";
import { confirmEmailChange, removeProfilePhoto, updateCurrentUserProfile, uploadProfilePhoto } from "@/shared/services/me";
import { validateProfilePhoto } from "@/lib/utils/photo-crop";
import type { WorkspaceRole } from "@/shared/types";

import { PhotoCropModal } from "@/components/profile/photo-crop-modal";
import { I } from "@/components/prototype/ui";
import { WkModal } from "@/components/workspace-settings/wk-modal";

export const Route = createFileRoute("/(private)/(app)/settings")({
  component: SettingsScreen,
});

const ROLE_LABEL: Record<WorkspaceRole, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  member: "Membro",
  aprovador: "Aprovador",
  observador: "Observador",
  juridico: "Jurídico",
  financeiro: "Financeiro",
  analista: "Analista",
  cliente: "Cliente",
};

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

interface FieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  error?: string;
  type?: string;
  pre?: string;
  readOnly?: boolean;
  /** Somente leitura por regra do produto (não é só estado temporário de envio). */
  locked?: boolean;
  /** Explicação curta abaixo do campo (ex.: por que está bloqueado). */
  hint?: string;
  autoComplete?: string;
  inputMode?: "email" | "tel" | "text";
  onChange?: (v: string) => void;
}

/** `mpFd` do protótipo. Campo editável = branco com borda; somente leitura = cinza com cadeado. */
function Field({
  id,
  label,
  value,
  placeholder,
  error,
  type,
  pre,
  readOnly,
  locked,
  autoComplete,
  inputMode,
  hint,
  onChange,
}: FieldProps) {
  return (
    <div className={`mpx-fd ${error ? "bad" : ""}`}>
      <label htmlFor={id}>
        {label}
        {locked ? <em>Somente leitura</em> : null}
      </label>
      <div className={`mpx-in ${locked ? "ro" : ""}`}>
        {pre ? <span>{pre}</span> : null}
        <input
          id={id}
          type={type}
          placeholder={placeholder}
          value={value}
          readOnly={readOnly || locked}
          aria-readonly={locked ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          autoComplete={autoComplete ?? "off"}
          inputMode={inputMode}
          onChange={(e) => onChange?.(e.target.value)}
        />
        {locked ? <I n="lock" cls="mpx-lock" /> : null}
      </div>
      {error ? (
        <small id={`${id}-err`} role="alert">
          {error}
        </small>
      ) : hint ? (
        <small className="mpx-hint">{hint}</small>
      ) : null}
    </div>
  );
}

function SettingsScreen() {
  const { user, setUser } = useAuth();
  const { workspaces, selectedWorkspace, selectWorkspace } = useWorkspaceContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [err, setErr] = useState<{ n?: string; e?: string }>({});
  const [photoBroken, setPhotoBroken] = useState(false);
  const [picked, setPicked] = useState<File | null>(null);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  // A API não reenvia o código em menos de 1 min; o botão espera esse tempo.
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState<string | null>(null);
  const leaving = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user) {
      setName(user.name ?? "");
      setEmail(user.email ?? "");
    }
  }, [user]);

  const photo = user?.avatar ? getUploadUrl(user.avatar) : undefined;
  useEffect(() => setPhotoBroken(false), [photo]);

  const { mutate, isPending } = useMutation({
    mutationFn: updateCurrentUserProfile,
    onSuccess: (updated) => {
      setUser(updated);
      void queryClient.invalidateQueries({ queryKey: ["get-current-user"] });
      if (updated.pending_email) {
        // O e-mail só troca depois do código enviado ao endereço novo.
        setSentTo(updated.pending_email);
        setCooldown(60);
        setCodeOpen(true);
        setCode("");
        setCodeErr(null);
        toast.success("Alterações salvas. Enviamos um código para o e-mail novo.");
      } else {
        toast.success("Alterações salvas");
      }
    },
    onError: (e: unknown) => {
      const message = e instanceof Error ? e.message : "Não foi possível salvar as alterações.";
      // Conflito de e-mail volta da API como mensagem; mostra junto do campo.
      if (/e-?mail/i.test(message)) setErr((p) => ({ ...p, e: message }));
      else toast.error(message);
    },
  });

  const { mutate: confirmEmail, isPending: confirmingEmail } = useMutation({
    mutationFn: confirmEmailChange,
    onSuccess: (res) => {
      if (user) setUser({ ...user, email: res.email || user.email, pending_email: null });
      void queryClient.invalidateQueries({ queryKey: ["get-current-user"] });
      setCodeOpen(false);
      setSentTo(null);
      setCode("");
      toast.success("E-mail atualizado");
    },
    onError: (e: unknown) => setCodeErr(e instanceof Error ? e.message : "Não foi possível confirmar o e-mail."),
  });

  const { mutate: sendPhoto, isPending: sendingPhoto } = useMutation({
    mutationFn: (blob: Blob) => uploadProfilePhoto(blob),
    onSuccess: (updated) => {
      setUser(updated);
      void queryClient.invalidateQueries({ queryKey: ["get-current-user"] });
      setPicked(null);
      setPhotoErr(null);
      toast.success("Foto atualizada");
    },
    onError: (e: unknown) => setPhotoErr(e instanceof Error ? e.message : "Não foi possível enviar a foto."),
  });

  const { mutate: dropPhoto, isPending: removingPhoto } = useMutation({
    mutationFn: removeProfilePhoto,
    onSuccess: (updated) => {
      setUser(updated);
      void queryClient.invalidateQueries({ queryKey: ["get-current-user"] });
      setPhotoErr(null);
      toast.success("Foto removida");
    },
    onError: (e: unknown) => setPhotoErr(e instanceof Error ? e.message : "Não foi possível remover a foto."),
  });

  const { mutate: doLogout, isPending: loggingOut } = useMutation({
    mutationFn: logout,
    onSettled: () => {
      clearClientSession(queryClient);
      setUser(null);
      navigate({ to: "/sign-in", replace: true });
    },
  });

  const dirty = !!user && (name.trim() !== (user.name ?? "") || email.trim() !== (user.email ?? ""));

  // Sair da tela com alterações não salvas pede confirmação (navegação interna e fechar/recarregar a aba).
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: () => dirty && !leaving.current,
    withResolver: true,
  });

  if (!user) return null;

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = validateProfilePhoto(file);
    setPhotoErr(problem);
    if (!problem) setPicked(file);
  };

  const save = () => {
    const er: { n?: string; e?: string } = {};
    if (name.trim().length < 2) er.n = "Informe seu nome";
    else if (name.trim().length > 120) er.n = "Nome muito longo";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) er.e = "Digite um e-mail válido";
    setErr(er);
    if (er.n || er.e) return;
    mutate({ name: name.trim(), email: email.trim() });
  };

  const clear = (k: "n" | "e") => setErr((p) => ({ ...p, [k]: undefined }));
  const roleLabel = selectedWorkspace?.role
    ? (ROLE_LABEL[selectedWorkspace.role] ?? selectedWorkspace.role)
    : "";

  return (
    <div className="pv">
      <div className="wrap" style={{ maxWidth: "none" }}>
        <div className="head fade">
          <div>
            <h1>Meu perfil</h1>
            <p>Gerencie suas informações pessoais e sua conta.</p>
          </div>
        </div>
        <div className="fade">
          <div className="mpx-g">
            <aside className="mpx-side">
              <div className="mpx-id">
                <div className={`mpx-av${sendingPhoto || removingPhoto ? " busy" : ""}`}>
                  {photo && !photoBroken ? (
                    <img src={photo} alt={`Foto de ${user.name}`} onError={() => setPhotoBroken(true)} />
                  ) : (
                    <span aria-hidden="true">{initialsOf(user.name)}</span>
                  )}
                </div>
                <div className="mpx-who">
                  <b>{user.name}</b>
                  <small>{user.email}</small>
                  {roleLabel ? <span className="mpx-rl">{roleLabel}</span> : null}
                  {selectedWorkspace ? <small className="mpx-cw">em {selectedWorkspace.name}</small> : null}
                </div>
                <div className="mpx-ph-w">
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    aria-label="Escolher foto de perfil"
                    onChange={pickFile}
                  />
                  <div className="mpx-ph">
                    <button
                      type="button"
                      className="btn out"
                      disabled={sendingPhoto || removingPhoto}
                      onClick={() => fileInput.current?.click()}
                    >
                      <I n="image" cls="sm" />
                      {photo ? "Alterar foto" : "Adicionar foto"}
                    </button>
                    {photo ? (
                      <button
                        type="button"
                        className="btn out dng"
                        disabled={sendingPhoto || removingPhoto}
                        aria-busy={removingPhoto}
                        onClick={() => dropPhoto()}
                      >
                        {removingPhoto ? <I n="refresh" cls="sm spin" /> : <I n="trash" cls="sm" />}
                        {removingPhoto ? "Removendo…" : "Remover"}
                      </button>
                    ) : null}
                  </div>
                  {photoErr && !picked ? (
                    <p className="mpx-ph-er" role="alert">
                      {photoErr}
                    </p>
                  ) : (
                    <small className="mpx-hint">JPEG, PNG ou WebP, até 5 MB.</small>
                  )}
                </div>
              </div>
              {workspaces.length > 0 ? (
                <section className="mpx-wc" aria-labelledby="mpx-ws-h">
                  <h3 id="mpx-ws-h">
                    Workspaces
                    <em>{workspaces.length}</em>
                  </h3>
                  <ul className="mpx-wl" tabIndex={0} aria-label="Lista de workspaces">
                    {workspaces.map((w) => {
                      const wp = w.photo ? getUploadUrl(w.photo) : undefined;
                      const current = w.id === selectedWorkspace?.id;
                      const body = (
                        <>
                          <span className="brand">
                            {wp ? (
                              <img
                                src={wp}
                                alt=""
                                style={{
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "cover",
                                }}
                              />
                            ) : (
                              initialsOf(w.name)
                            )}
                          </span>
                          <span className="wt">
                            <b>{w.name}</b>
                            <small>{w.role ? (ROLE_LABEL[w.role] ?? w.role) : ""}</small>
                          </span>
                          {current ? <span className="tag">Atual</span> : <span className="go">Acessar</span>}
                        </>
                      );
                      return (
                        <li key={w.id} className={current ? "cur" : ""}>
                          {current ? (
                            <div className="mpx-wr">{body}</div>
                          ) : (
                            <button
                              type="button"
                              className="mpx-wr"
                              aria-label={`Acessar ${w.name}`}
                              onClick={() => {
                                selectWorkspace(w);
                                navigate({ to: "/" });
                              }}
                            >
                              {body}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
            </aside>
            <div className="mpx-cl">
              <section className="mpx-cd">
                <div className="mpx-h">
                  <h3>Informações pessoais</h3>
                  <p>Como você aparece para a sua equipe e para os criadores.</p>
                </div>
                <div className="mpx-fs">
                  <Field
                    id="mpn"
                    label="Nome completo"
                    value={name}
                    placeholder="Como você se chama"
                    autoComplete="name"
                    readOnly={isPending}
                    error={err.n}
                    onChange={(v) => {
                      setName(v);
                      clear("n");
                    }}
                  />
                  <Field
                    id="mpe"
                    label="E-mail"
                    type="email"
                    value={email}
                    placeholder="voce@email.com"
                    autoComplete="email"
                    inputMode="email"
                    readOnly={isPending}
                    error={err.e}
                    hint={user.pending_email ? `Aguardando confirmação de ${user.pending_email}.` : undefined}
                    onChange={(v) => {
                      setEmail(v);
                      clear("e");
                    }}
                  />
                  {user.pending_email ? (
                    <button type="button" className="btn out" onClick={() => { setCode(""); setCodeErr(null); setCodeOpen(true); }}>
                      <I n="send" cls="sm" />
                      Digitar código de confirmação
                    </button>
                  ) : null}
                  <Field
                    id="mpt"
                    label="Celular com DDD"
                    value={user.phone ? formatPhoneNumber(user.phone) : ""}
                    placeholder="Não informado"
                    pre="BR +55"
                    locked
                    hint="O celular não pode ser alterado por aqui."
                  />
                </div>
                <div className="mpx-ac">
                  <span className={`mpx-st${dirty ? " dirty" : ""}`} role="status" aria-live="polite">
                    {isPending ? (
                      "Salvando…"
                    ) : dirty ? (
                      <>
                        <i className="dot" aria-hidden="true" />
                        Você tem alterações não salvas
                      </>
                    ) : (
                      <>
                        <I n="check" cls="sm" />
                        Tudo salvo
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className="btn"
                    disabled={!dirty || isPending}
                    aria-busy={isPending}
                    onClick={save}
                  >
                    {isPending ? <I n="refresh" cls="sm spin" /> : <I n="check" cls="sm" />}
                    {isPending ? "Salvando…" : "Salvar alterações"}
                  </button>
                </div>
              </section>
              <section className="mpx-cd mpx-out" aria-label="Sair da conta">
                <div className="mpx-rw">
                  <span aria-hidden="true">
                    <I n="logout" />
                  </span>
                  <div>
                    <b>Sair da conta</b>
                    <small>Você precisará entrar de novo para acessar o HypeApp.</small>
                  </div>
                  <button type="button" className="btn sair" onClick={() => setConfirmLogout(true)}>
                    Sair
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
      {picked ? (
        <PhotoCropModal
          file={picked}
          pending={sendingPhoto}
          error={photoErr}
          onClose={() => {
            setPicked(null);
            setPhotoErr(null);
          }}
          onConfirm={(blob) => {
            setPhotoErr(null);
            sendPhoto(blob);
          }}
        />
      ) : null}
      {codeOpen && (sentTo ?? user.pending_email) ? (
        <WkModal
          cls="wkm"
          sub="Troca de e-mail"
          title="Confirme o e-mail novo"
          onClose={() => setCodeOpen(false)}
          footer={
            <>
              <button type="button" className="btn out" disabled={isPending || cooldown > 0} onClick={() => mutate({ email: (sentTo ?? user.pending_email) as string })}>
                {cooldown > 0 ? `Reenviar código (${cooldown}s)` : "Reenviar código"}
              </button>
              <button
                type="button"
                className="btn"
                disabled={confirmingEmail || code.length !== 6}
                onClick={() => {
                  setCodeErr(null);
                  confirmEmail(code);
                }}
              >
                {confirmingEmail ? "Confirmando…" : "Confirmar e-mail"}
              </button>
            </>
          }
        >
          <p className="wkm-hn">
            Enviamos um código de 6 dígitos para {sentTo ?? user.pending_email}. Ele vale por 15 minutos.
          </p>
          <div className={`mpx-fd ${codeErr ? "bad" : ""}`}>
            <label htmlFor="mpc">Código de confirmação</label>
            <div className="mpx-in">
              <input
                id="mpc"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={code}
                aria-invalid={codeErr ? true : undefined}
                aria-describedby={codeErr ? "mpc-err" : undefined}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                  setCodeErr(null);
                }}
              />
            </div>
            {codeErr ? (
              <small id="mpc-err" role="alert">
                {codeErr}
              </small>
            ) : null}
          </div>
        </WkModal>
      ) : null}
      {confirmLogout ? (
        <WkModal
          cls="wkm"
          sub="Sessão"
          title="Sair da conta?"
          onClose={() => setConfirmLogout(false)}
          footer={
            <>
              <button type="button" className="btn out" onClick={() => setConfirmLogout(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn dng"
                disabled={loggingOut}
                onClick={() => {
                  leaving.current = true;
                  doLogout();
                }}
              >
                <I n="logout" cls="sm" />
                {loggingOut ? "Saindo…" : "Sair"}
              </button>
            </>
          }
        >
          <p className="wkm-hn">
            Você precisará entrar de novo para acessar o HypeApp neste dispositivo.
            {dirty ? " As alterações não salvas serão perdidas." : ""}
          </p>
        </WkModal>
      ) : null}
      {blocker.status === "blocked" ? (
        <WkModal
          cls="wkm"
          sub="Alterações pendentes"
          title="Sair sem salvar?"
          onClose={() => blocker.reset?.()}
          footer={
            <>
              <button type="button" className="btn out" onClick={() => blocker.reset?.()}>
                Continuar editando
              </button>
              <button type="button" className="btn dng" onClick={() => blocker.proceed?.()}>
                Descartar e sair
              </button>
            </>
          }
        >
          <p className="wkm-hn">
            Você alterou seus dados e ainda não salvou. Se sair agora, as alterações serão perdidas.
          </p>
        </WkModal>
      ) : null}
    </div>
  );
}
