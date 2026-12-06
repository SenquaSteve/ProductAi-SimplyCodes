import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { getSignInUrl } from "@workos-inc/authkit-nextjs";
import { authConfigured } from "@/lib/auth";

export async function GET(req: Request) {
  if (!authConfigured()) return NextResponse.redirect(new URL("/", req.url));
  // Sign-in has to start on the host that owns the callback, or the PKCE cookie is set on the wrong host
  // (a Vercel preview or deployment URL) and the callback fails.
  const canonical = new URL(process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI as string);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host && host !== canonical.host) return NextResponse.redirect(new URL("/sign-in", canonical.origin));
  redirect(await getSignInUrl());
}
