/** State returned by form Server Actions and read with useActionState (same shape as Phase 1). */
export type FieldErrors = Record<string, string | undefined>;

export type FormState =
  | { status: "idle" }
  | { status: "success"; message?: string }
  | { status: "error"; message: string; fieldErrors?: FieldErrors };

export const IDLE: FormState = { status: "idle" };

export const GENERIC_ERROR_MESSAGE = "Something went wrong on our side. Please try again in a moment.";
export const FORBIDDEN_MESSAGE = "You don't have permission to do that. Ask a Client Admin if you need access.";
export const NOT_CONFIGURED_MESSAGE =
  "The dashboard isn't connected to its database yet. Set MONGODB_URI in .env.local and try again.";
