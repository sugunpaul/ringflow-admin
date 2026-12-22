import { z } from "zod";

// Same password rules as the Phase 1 website (lib/validation/auth.ts there).
export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use 128 characters or fewer.")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number.");

export const emailSchema = z.string().trim().min(1, "Enter your email address.").max(254).email("Enter a valid email address.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const updatePasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { message: "Passwords don't match.", path: ["confirmPassword"] });

/** Only same-app paths under /app are allowed as post-login destinations. */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!/^\/app(\/[A-Za-z0-9\-_/]*)?(\?[A-Za-z0-9\-_=&%.]*)?$/.test(value)) return null;
  if (value.includes("//")) return null;
  return value;
}
