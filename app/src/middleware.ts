import { NextResponse } from "next/server";
import { authkitMiddleware } from "@workos-inc/authkit-nextjs";

// Sign-in is optional: without the WorkOS variables the site runs as before and
// the claims API reports that claiming is not set up.
const configured = Boolean(
  process.env.WORKOS_CLIENT_ID?.trim() &&
    (process.env.WORKOS_COOKIE_PASSWORD?.trim().length ?? 0) >= 32 &&
    process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI?.trim()
);

export default configured ? authkitMiddleware() : () => NextResponse.next();

// Only the routes that read the session. The gift list and the MCP routes stay untouched.
export const config = { matcher: ["/api/claims", "/sign-in", "/sign-out", "/callback"] };
