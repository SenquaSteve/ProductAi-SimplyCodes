import { NextResponse } from "next/server";
import { authConfigured, getViewer } from "@/lib/auth";
import { CLAIM_HOLD_MS, MAX_CLAIMS_PER_PERSON, getClaimStore, type ClaimRecord } from "@/lib/claims";
import { callMcpTool } from "@/lib/mcp";

export const dynamic = "force-dynamic";

/** What a visitor may know about a claim: who (first name, last initial), whether it is theirs, and until when. */
function publicClaim(c: ClaimRecord, viewerId?: string) {
  return {
    by: c.userId === viewerId ? "you" : c.name,
    mine: c.userId === viewerId,
    claimedAt: c.claimedAt,
    expiresAt: c.expiresAt,
  };
}

function parseRegistryId(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Cookies ride along on cross-site form posts; a write must come from this site's own pages. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The gift must be on the registry's list of gifts still available, as MyRegistry reports it now. */
async function findAvailableGift(registryId: number, giftId: string) {
  const res = await callMcpTool(
    "myregistry",
    "list_gifts_registry",
    { registryId, purchaseStatus: "available" },
    { useCache: true }
  );
  const container = (res.structured.data as Record<string, unknown> | undefined) ?? res.structured;
  const gifts = Array.isArray(container.gifts) ? (container.gifts as Record<string, unknown>[]) : [];
  return gifts.find((g) => String(g.giftId) === giftId && !g.isUnavailable) ?? null;
}

/** Only ever send a donor to MyRegistry's own purchase page. */
function purchaseUrlOf(gift: Record<string, unknown>): string | null {
  try {
    const u = new URL(String(gift.giftPurchaseUrl || ""));
    return u.protocol === "https:" && u.hostname === "www.myregistry.com" ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const registryId = parseRegistryId(new URL(req.url).searchParams.get("registryId"));
  if (!registryId) return NextResponse.json({ error: "Valid numeric registryId is required" }, { status: 400 });

  const store = getClaimStore();
  const ready = authConfigured() && Boolean(store);
  if (!ready || !store) {
    return NextResponse.json({ configured: false, viewer: null, claims: {}, maxPerPerson: MAX_CLAIMS_PER_PERSON });
  }
  try {
    const viewer = await getViewer();
    const all = await store.list(registryId);
    const claims = Object.fromEntries(Object.entries(all).map(([id, c]) => [id, publicClaim(c, viewer?.id)]));
    return NextResponse.json({
      configured: true,
      viewer: viewer ? { displayName: viewer.displayName } : null,
      claims,
      maxPerPerson: MAX_CLAIMS_PER_PERSON,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load claims";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

async function readWrite(req: Request) {
  const store = getClaimStore();
  if (!authConfigured() || !store) {
    return { fail: NextResponse.json({ error: "Claiming is not set up on this site" }, { status: 503 }) };
  }
  if (!sameOrigin(req)) return { fail: NextResponse.json({ error: "Cross-site request refused" }, { status: 403 }) };
  const viewer = await getViewer();
  if (!viewer) return { fail: NextResponse.json({ error: "Sign in to claim a gift" }, { status: 401 }) };
  const body = (await req.json().catch(() => null)) as { registryId?: unknown; giftId?: unknown } | null;
  const registryId = parseRegistryId(body?.registryId);
  const giftId = typeof body?.giftId === "string" || typeof body?.giftId === "number" ? String(body.giftId) : "";
  if (!registryId || !/^\d{1,15}$/.test(giftId)) {
    return { fail: NextResponse.json({ error: "registryId and giftId are required" }, { status: 400 }) };
  }
  return { store, viewer, registryId, giftId };
}

export async function POST(req: Request) {
  try {
    const ctx = await readWrite(req);
    if ("fail" in ctx) return ctx.fail;
    const { store, viewer, registryId, giftId } = ctx;

    const gift = await findAvailableGift(registryId, giftId);
    if (!gift) {
      return NextResponse.json(
        { error: "That gift is no longer on the list of available gifts" },
        { status: 404 }
      );
    }

    const now = Date.now();
    const mine: ClaimRecord = {
      giftId,
      userId: viewer.id,
      name: viewer.displayName,
      email: viewer.email,
      claimedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CLAIM_HOLD_MS).toISOString(),
    };
    const winner = await store.claim(registryId, mine, MAX_CLAIMS_PER_PERSON);
    if (winner === "limit") {
      return NextResponse.json(
        { error: `You can hold ${MAX_CLAIMS_PER_PERSON} gifts at a time. Buy or release one first.` },
        { status: 409 }
      );
    }
    if (winner.userId !== viewer.id) {
      return NextResponse.json(
        { error: "Someone else claimed this gift first", claim: publicClaim(winner, viewer.id) },
        { status: 409 }
      );
    }
    return NextResponse.json({ claim: publicClaim(winner, viewer.id), purchaseUrl: purchaseUrlOf(gift) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Claim failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await readWrite(req);
    if ("fail" in ctx) return ctx.fail;
    const result = await ctx.store.release(ctx.registryId, ctx.giftId, ctx.viewer.id);
    if (result === "not_owner") {
      return NextResponse.json({ error: "Only the person who claimed a gift can release it" }, { status: 403 });
    }
    return NextResponse.json({ released: result === "released" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Release failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
