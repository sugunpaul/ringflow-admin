import { z } from "zod";

/** A MongoDB ObjectId as a 24-character hex string. */
export const objectId = () => z.string().regex(/^[0-9a-f]{24}$/i, "Not found.");
