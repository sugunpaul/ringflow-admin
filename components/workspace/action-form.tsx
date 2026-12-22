"use client";

import { createContext, use, useActionState, useEffect, useRef, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { FormAlert } from "@/components/ui/form";
import { IDLE, type FormState } from "@/lib/form-state";

const StateContext = createContext<FormState>(IDLE);

/**
 * A form bound to a Server Action with useActionState. Shows the action's
 * message above the fields; <FieldError name="..."/> shows per-field errors.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  showSuccess = true,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  showSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, IDLE);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state.status === "success") ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={ref} action={formAction} className={className} noValidate>
      {state.status === "error" ? (
        <div className="mb-4">
          <FormAlert tone="error">{state.message}</FormAlert>
        </div>
      ) : state.status === "success" && showSuccess && state.message ? (
        <div className="mb-4">
          <FormAlert tone="success">{state.message}</FormAlert>
        </div>
      ) : null}
      <StateContext value={state}>{children}</StateContext>
    </form>
  );
}

export function FieldError({ name }: { name: string }) {
  const state = use(StateContext);
  const message = state.status === "error" ? state.fieldErrors?.[name] : undefined;
  if (!message) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
      <AlertCircle aria-hidden className="size-3.5 shrink-0" />
      {message}
    </p>
  );
}
