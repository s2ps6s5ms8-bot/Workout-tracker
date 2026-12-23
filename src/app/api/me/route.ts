import { json, requireViewer, viewerLabel } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  return json({
    name: viewerLabel(identity),
    kind: identity.kind,
  });
}
