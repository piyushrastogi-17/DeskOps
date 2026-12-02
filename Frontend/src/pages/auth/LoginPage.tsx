import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "../../components/ui/Button";
import { Field } from "../../components/ui/Field";
import { useAuth } from "../../context/auth";
import { ApiError } from "../../services/api";

const loginSchema = z.object({
  organizationId: z.string().trim().pipe(z.uuid("Enter a valid organisation ID.")),
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password."),
});

export function LoginPage() {
  const { signIn } = useAuth();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { organizationId: "", email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      // RequireGuest redirects once the user is set.
      await signIn(values);
    } catch (error) {
      setError("root", {
        message:
          error instanceof ApiError && error.status < 500
            ? error.message
            : "We could not sign you in. Please try again.",
      });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 pb-1 lg:pb-2">
        <h1 className="text-2xl leading-[1.2] font-semibold tracking-[-0.02em]">
          Sign in to DeskOps
        </h1>
        <p className="leading-[1.4] text-muted">
          <span className="hidden lg:inline">Welcome back. </span>
          Sign in with the work email your organisation uses.
        </p>
      </div>

      <Field
        id="organizationId"
        label="Organisation"
        description="The organisation ID your admin gave you"
        error={errors.organizationId?.message}
      >
        {(control) => (
          <input {...control} {...register("organizationId")} />
        )}
      </Field>

      <Field id="email" label="Work email" error={errors.email?.message}>
        {(control) => (
          <input
            {...control}
            {...register("email")}
            type="email"
            autoComplete="username"
            placeholder="you@company.com"
          />
        )}
      </Field>

      <Field id="password" label="Password" error={errors.password?.message}>
        {(control) => (
          <input
            {...control}
            {...register("password")}
            type="password"
            autoComplete="current-password"
          />
        )}
      </Field>

      {errors.root && (
        <p role="alert" className="text-danger">
          {errors.root.message}
        </p>
      )}

      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}
