import { NextResponse } from "next/server";
import { signOut } from "@workos-inc/authkit-nextjs";
import { authConfigured, sameOrigin } from "@/lib/auth";

// POST from this site only, so a link, image or form on another site cannot sign someone out.
export async function POST(req: Request) {
  const home = new URL("/", req.url);
  if (!authConfigured() || !sameOrigin(req)) return NextResponse.redirect(home, 303);
  // The home URL must be listed as a sign-out redirect on the WorkOS application.
  await signOut({ returnTo: home.origin });
  return NextResponse.redirect(home, 303);
}
