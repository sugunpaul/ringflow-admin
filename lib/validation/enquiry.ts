import { z } from "zod";
import { objectId } from "@/lib/validation/ids";

export const ENQUIRY_STATUSES = ["new", "contacted", "in_progress", "converted", "closed"] as const;
export const ENQUIRY_SOURCES = ["missed_call", "answered_call", "whatsapp", "website", "walk_in", "other"] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => v || null);

export const enquiryFieldsSchema = z.object({
  customerName: z.string().trim().min(1, "Enter the customer's name.").max(120, "Use 120 characters or fewer."),
  phone: optionalText(40, "Use 40 characters or fewer.").refine((v) => v === null || /^[+\d][\d\s()-]{5,38}$/.test(v), "Enter a valid phone number."),
  email: optionalText(254, "Use 254 characters or fewer.").refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email address."),
  source: z.enum(ENQUIRY_SOURCES, "Choose a source."),
  status: z.enum(ENQUIRY_STATUSES, "Choose a status."),
  notes: optionalText(4000, "Use 4,000 characters or fewer."),
  followUpDate: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date.")
    .transform((v) => v || null),
  assignedTo: z.union([objectId(), z.literal("")]).optional(),
});

export function readEnquiryForm(form: FormData) {
  return {
    customerName: form.get("customerName") ?? "",
    phone: form.get("phone") ?? "",
    email: form.get("email") ?? "",
    source: form.get("source") ?? "",
    status: form.get("status") ?? "",
    notes: form.get("notes") ?? "",
    followUpDate: form.get("followUpDate") ?? "",
    assignedTo: form.get("assignedTo") ?? undefined,
  };
}
