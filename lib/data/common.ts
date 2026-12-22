import "server-only";

import { cache } from "react";
import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { userProfiles } from "@/lib/auth/users";
import { isIdString } from "@/lib/db/ids";
import { isYmd } from "@/lib/dates";

export type SearchParams = Record<string, string | string[] | undefined>;

export const PAGE_SIZE = 20;

export function param(params: SearchParams, key: string): string | undefined {
  const v = params[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s === undefined || s === "" ? undefined : s;
}

/** Accepts the value only if it is one of `allowed`. */
export function enumParam<T extends string>(params: SearchParams, key: string, allowed: readonly T[]): T | undefined {
  const v = param(params, key);
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

export function pageParam(params: SearchParams): number {
  const n = Number(param(params, "page"));
  return Number.isInteger(n) && n > 0 && n < 10_000 ? n : 1;
}

export function dateParam(params: SearchParams, key: string): string | undefined {
  const v = param(params, key);
  return isYmd(v) ? v : undefined;
}

/** A record id from the URL (24-character hex ObjectId), or undefined. */
export function idParam(value: string | undefined): string | undefined {
  return isIdString(value) ? value : undefined;
}

/** Free-text search input: letters, digits, spaces and + @ . - only, max 60 characters. */
export function searchTerm(value: string | undefined): string | undefined {
  const cleaned = value?.replace(/[^\p{L}\p{N}\s+@.\-]/gu, "").trim().slice(0, 60);
  return cleaned ? cleaned : undefined;
}

/** Case-insensitive "contains" match for a sanitized search term (regex characters escaped). */
export function contains(term: string) {
  return { $regex: term.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&"), $options: "i" };
}

/** $or over several fields for a search term. */
export function searchAny(term: string | undefined, fields: string[]) {
  return term ? { $or: fields.map((f) => ({ [f]: contains(term) })) } : {};
}

/** The organization's timezone (one lookup per request; any member can read it). */
export const getOrgTimezone = cache(async (ws: Workspace): Promise<string> => {
  const t = await tenantDb(ws);
  const s = await t.findOne("organization_settings");
  const tz = s?.timezone;
  try {
    if (tz) new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz || "UTC";
  } catch {
    return "UTC";
  }
});

/** Display names of the organization's members, for "assigned to" columns. */
export const getMemberDirectory = cache(async (ws: Workspace): Promise<Map<string, { name: string; role: string; status: string }>> => {
  const t = await tenantDb(ws);
  const members = await t.find("organization_members", {}, { projection: { userId: 1, role: 1, status: 1 } });
  const profiles = await userProfiles(members.map((m) => m.userId));
  return new Map(
    members.map((m) => {
      const p = profiles.get(m.userId.toHexString());
      return [m.userId.toHexString(), { name: p?.fullName || p?.email || "Team member", role: m.role, status: m.status }];
    }),
  );
});
