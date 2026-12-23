import { error, json, ownerKey, requireViewer } from "@/lib/http";
import { activateSplit } from "@/lib/splits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return error("Split not found.", 404);
  const split = await activateSplit(ownerKey(identity), id);
  if (!split) return error("Split not found.", 404);
  return json({ split });
}
