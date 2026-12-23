import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";

export const NO_STORE = { "cache-control": "private, no-store" };

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export function error(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: NO_STORE });
}

export async function requireViewer(
  request: Request,
): Promise<VerifiedIdentity | Response> {
  return requireIdentity(request);
}

export function ownerKey(identity: VerifiedIdentity): string {
  return `${identity.stage}:${identity.sub}`;
}

export function viewerLabel(identity: VerifiedIdentity): string {
  if (identity.kind === "key") return identity.name || "API key";
  return identity.name || "You";
}
