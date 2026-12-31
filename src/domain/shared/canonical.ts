import { sha256 as sha256Digest } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([left], [right]) => left.localeCompare(right),
    );
    for (const entry of entries) entry[1] = sortValue(entry[1]);
    return Object.fromEntries(entries);
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

const encoder = new TextEncoder();

export function sha256(value: unknown): string {
  const input = typeof value === "string" ? value : canonicalJson(value);
  return bytesToHex(sha256Digest(encoder.encode(input)));
}
