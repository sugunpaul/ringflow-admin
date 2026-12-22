import { z } from "zod";

export const GREETING_LANGUAGES = [
  { value: "en-GB", label: "English (UK)" },
  { value: "en-US", label: "English (US)" },
  { value: "en-IN", label: "English (India)" },
  { value: "hi-IN", label: "Hindi" },
  { value: "es-ES", label: "Spanish" },
  { value: "fr-FR", label: "French" },
  { value: "de-DE", label: "German" },
  { value: "ar-AE", label: "Arabic" },
] as const;
export const VOICE_GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "neutral", label: "Neutral" },
] as const;
export const VOICE_STYLES = [
  { value: "warm", label: "Warm" },
  { value: "professional", label: "Professional" },
  { value: "energetic", label: "Energetic" },
  { value: "calm", label: "Calm" },
] as const;

const v = <T extends readonly { value: string }[]>(o: T) => o.map((x) => x.value) as unknown as [T[number]["value"], ...T[number]["value"][]];
const message = (label: string) => z.string().trim().max(500, `${label}: use 500 characters or fewer.`);

export const greetingSchema = z.object({
  business_greeting: message("Business greeting").min(1, "Enter the business greeting."),
  welcome_message: message("Welcome message"),
  language: z.enum(v(GREETING_LANGUAGES), "Choose a language."),
  voice_gender: z.enum(v(VOICE_GENDERS)),
  voice_style: z.enum(v(VOICE_STYLES)),
  speaking_rate: z.coerce.number().min(0.5, "Use 0.5–1.5.").max(1.5, "Use 0.5–1.5."),
  name_pronunciation: z.string().trim().max(200, "Use 200 characters or fewer."),
  business_hours_greeting: message("Business hours greeting"),
  after_hours_greeting: message("After-hours greeting"),
  holiday_greeting: message("Holiday greeting"),
  fallback_message: message("Fallback message").min(1, "Enter a fallback message."),
});

export type GreetingValues = z.infer<typeof greetingSchema>;
export const GREETING_FIELDS = Object.keys(greetingSchema.shape) as (keyof GreetingValues)[];
