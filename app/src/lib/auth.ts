import { withAuth } from "@workos-inc/authkit-nextjs";

export interface Viewer {
  id: string;
  email: string;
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

export function publicName(firstName?: string | null, lastName?: string | null, email?: string | null): string {
  const first = (firstName || "").trim();
  const last = (lastName || "").trim();
  if (first) return last ? `${first} ${last[0].toUpperCase()}.` : first;
  const local = (email || "").split("@")[0];
  return local ? `${local.slice(0, 2)}…` : "a signed-in donor";
}

/** The signed-in person, or null. Only valid on routes the middleware matcher covers. */
export async function getViewer(): Promise<Viewer | null> {
  if (!authConfigured()) return null;
  const { user } = await withAuth();
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: publicName(user.firstName, user.lastName, user.email),
  };
}
