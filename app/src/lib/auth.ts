import { withAuth } from "@workos-inc/authkit-nextjs";

export interface Viewer {
  id: string;
  /** What other visitors see: first name and last initial, never the email address. */
  displayName: string;
}

/** WorkOS sign-in runs keyless (PKCE public client): a client id and a cookie password, no secret key. */
export function authConfigured(): boolean {
  return Boolean(
    process.env.WORKOS_CLIENT_ID?.trim() &&
      (process.env.WORKOS_COOKIE_PASSWORD?.trim().length ?? 0) >= 32 &&
      process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI?.trim()
  );
}

/** A name is public and typed by the person: keep one word of letters, capped, and never fall back to the email. */
export function publicName(firstName?: string | null, lastName?: string | null): string {
  const clean = (v?: string | null) =>
    ((v || "").trim().split(/\s+/)[0] || "").replace(/[^\p{L}'-]/gu, "").slice(0, 20);
  const first = clean(firstName);
  const last = clean(lastName);
  if (!first || first.toLowerCase() === "you") return "a signed-in donor";
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

/** Cookies ride along on cross-site form posts; a write must come from this site's own pages. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The signed-in person, or null. Only valid on routes the middleware matcher covers. */
export async function getViewer(): Promise<Viewer | null> {
  if (!authConfigured()) return null;
  const { user } = await withAuth();
  if (!user) return null;
  return {
    id: user.id,
    displayName: publicName(user.firstName, user.lastName),
  };
}
