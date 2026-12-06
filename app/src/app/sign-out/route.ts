import { NextResponse } from "next/server";
import { signOut } from "@workos-inc/authkit-nextjs";
import { authConfigured } from "@/lib/auth";

// POST only, so a link or an image on another site cannot sign someone out.
export async function POST(req: Request) {
  if (!authConfigured()) return NextResponse.redirect(new URL("/", req.url), 303);
  await signOut();
  return NextResponse.redirect(new URL("/", req.url), 303);
}
