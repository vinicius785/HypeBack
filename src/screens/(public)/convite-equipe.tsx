import React from "react";
import { createFileRoute, Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { firstAccess } from "@/shared/services/auth";
import { saveAuthToken } from "@/lib/utils/api";
import {
  FIRST_ACCESS_CODE_LENGTH,
  FIRST_ACCESS_PASSWORD_MAX,
  FIRST_ACCESS_PASSWORD_MIN,
  describeFirstAccessError,
  normalizeFirstAccessCode,
  type FirstAccessErrorText,
} from "@/lib/auth/first-access";

import { AccountSuspendedNotice } from "@/components/workspace-state/account-suspended-notice";
import { Input } from "@/components/ui/input";
import { ErrorMessage } from "@/components/ui/error-message";
import { Button } from "@/components/ui/button";
import { InputPassword } from "@/components/ui/input-password";
import { toast } from "sonner";

export const Route = createFileRoute("/(public)/convite-equipe")({
  component: RouteComponent,
  validateSearch: (search: Record<string, unknown>) => ({
    email: typeof search.email === "string" ? search.email.trim() : "",
  }),
});

const schema = z
  .object({
    code: z
      .string()
      .nonempty("Código é obrigatório")
      .regex(new RegExp(`^\\d{${FIRST_ACCESS_CODE_LENGTH}}$`), `Informe o código de ${FIRST_ACCESS_CODE_LENGTH} dígitos do e-mail`),
    name: z.string().trim().min(1, "Informe seu nome").max(100, "O nome deve ter no máximo 100 caracteres"),
    password: z
      .string()
      .nonempty("Senha é obrigatória")
      .min(FIRST_ACCESS_PASSWORD_MIN, `Senha deve ter no mínimo ${FIRST_ACCESS_PASSWORD_MIN} caracteres`)
      .max(FIRST_ACCESS_PASSWORD_MAX, `Senha deve ter no máximo ${FIRST_ACCESS_PASSWORD_MAX} caracteres`),
    confirmPassword: z.string().nonempty("Confirmação de senha é obrigatória"),
  })
  .refine((d) => d.password === d.confirmPassword, { path: ["confirmPassword"], message: "As senhas não coincidem" });

type FormData = z.infer<typeof schema>;

/**
 * Convite para a equipe da plataforma, para quem ainda não tem conta. O botão do e-mail traz `?email=` (sem token): o
 * e-mail aparece travado e a pessoa conclui o cadastro com o código do e-mail, o nome e a senha. A posse do e-mail é
 * provada pelo código (`POST /auth/first-access`); a resposta traz o token e a pessoa já entra, e o cartão do convite
 * (aceitar ou recusar) aparece no app.
 */
function RouteComponent() {
  const navigate = useNavigate();
  const { email } = useSearch({ from: "/(public)/convite-equipe" });
  const [serverText, setServerText] = React.useState<FirstAccessErrorText>({});

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { code: "", name: "", password: "", confirmPassword: "" },
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (d: FormData) => firstAccess({ email, code: d.code, password: d.password, name: d.name.trim() }),
    onSuccess: ({ token }) => {
      saveAuthToken(token);
      void navigate({ to: "/" });
    },
    onError: (error: Error) => {
      const text = describeFirstAccessError(error);
      setServerText(text);
      if (!text.form && !text.invalidInvite && !text.suspended && !text.fields) toast.error(error.message);
    },
  });

  if (!email) {
    return (
      <div className="flex w-full max-w-[400px] flex-col gap-5">
        <h1 className="text-[34px] font-semibold leading-[1.08] tracking-[-0.045em] text-neutral-950">Convite da equipe</h1>
        <p className="text-[15.5px] leading-normal text-neutral-500">
          Abra o botão do e-mail de convite para concluir o cadastro. Se você já tem conta, entre para ver o convite.
        </p>
        <Link to="/sign-in" className="w-fit text-[14.5px] font-semibold text-primary-600 hover:underline">
          Entrar
        </Link>
      </div>
    );
  }

  return (
    <form
      className="flex w-full max-w-[400px] flex-col gap-7"
      noValidate
      onSubmit={handleSubmit((d) => {
        setServerText({});
        mutate(d);
      })}
    >
      <div className="flex flex-col gap-2.5">
        <h1 className="text-[34px] font-semibold leading-[1.08] tracking-[-0.045em] text-neutral-950">Convite da equipe</h1>
        <p className="text-[15.5px] leading-normal text-neutral-500">
          Falta pouco para entrar na equipe do HypeApp. Conclua o cadastro com o código que enviamos para o seu e-mail.
        </p>
      </div>

      {serverText.suspended ? <AccountSuspendedNotice message={serverText.suspended} /> : null}

      <div className="flex flex-col gap-4">
        <Input label="E-mail" type="email" value={email} readOnly disabled autoComplete="username" />

        <Controller
          control={control}
          name="code"
          render={({ field }) => (
            <Input
              label="Código do e-mail"
              inputMode="numeric"
              autoComplete="one-time-code"
              spellCheck={false}
              placeholder="123456"
              maxLength={FIRST_ACCESS_CODE_LENGTH}
              error={errors.code?.message ?? serverText.fields?.code}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={field.value}
              onChange={(event) => field.onChange(normalizeFirstAccessCode(event.target.value))}
              onPaste={(event) => {
                event.preventDefault();
                field.onChange(normalizeFirstAccessCode(event.clipboardData.getData("text")));
              }}
            />
          )}
        />

        <Input
          label="Nome completo"
          autoComplete="name"
          placeholder="Como você se chama"
          error={errors.name?.message ?? serverText.fields?.name}
          {...register("name")}
        />

        <InputPassword
          label="Senha"
          autoComplete="new-password"
          placeholder={`Mínimo ${FIRST_ACCESS_PASSWORD_MIN} caracteres`}
          error={errors.password?.message ?? serverText.fields?.password}
          {...register("password")}
        />

        <InputPassword
          label="Confirmar senha"
          autoComplete="new-password"
          placeholder="Digite a senha novamente"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />
      </div>

      {serverText.invalidInvite ? (
        <ErrorMessage
          message="O código está errado ou venceu. Peça um novo convite à equipe do HypeApp."
          className="!text-[13.5px] !text-danger-600"
        />
      ) : null}
      {serverText.form ? <ErrorMessage message={serverText.form} className="!text-[13.5px] !text-danger-600" /> : null}

      <div className="flex flex-col gap-5 w-full">
        <Button type="submit" disabled={isPending} className="h-[58px] w-full min-w-full text-[15.5px]">
          {isPending ? "Entrando..." : "Concluir cadastro e entrar"}
        </Button>

        <p className="text-center text-[14.5px] text-neutral-500">
          Já tem conta?{" "}
          <Link to="/sign-in" search={{ email }} className="font-semibold text-primary-600 hover:underline">
            Entrar
          </Link>
        </p>
      </div>
    </form>
  );
}
