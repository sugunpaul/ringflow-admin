import { ObjectId } from "mongodb";

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export function isIdString(value: unknown): value is string {
  return typeof value === "string" && OBJECT_ID.test(value);
}

/** Parses an id from a URL, form or JSON body. Anything malformed becomes null. */
export function oid(value: unknown): ObjectId | null {
  return isIdString(value) ? new ObjectId(value) : null;
}

/** For ids already validated (zod `objectId()`): converts, and throws on anything malformed. */
export function toId(value: string): ObjectId {
  const id = oid(value);
  if (!id) throw new TypeError("Malformed id");
  return id;
}

const snake =(key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

type Plain = string | number | boolean | null | Plain[] | { [key: string]: Plain };

/**
 * Converts a MongoDB document into the plain row shape the UI uses:
 * `_id` → `id`, camelCase → snake_case, ObjectId → hex string, Date → ISO
 * string. Safe to pass to Client Components.
 */
export function toRow<T = Record<string, unknown>>(doc: unknown): T {
  return convert(doc) as T;
}

function convert(value: unknown): Plain {
  if (value === null || value === undefined) return null;
  if (value instanceof ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(convert);
  if (typeof value === "object") {
    const out: Record<string, Plain> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "organizationId") continue; // implied by the workspace; never needed by the UI
      out[k === "_id" ? "id" : snake(k)] = convert(v);
    }
    return out;
  }
  return value as Plain;
}

export const hex = (id: ObjectId | null | undefined): string | null => (id ? id.toHexString() : null);
