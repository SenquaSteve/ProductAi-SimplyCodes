import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { getSignInUrl } from "@workos-inc/authkit-nextjs";
import { authConfigured } from "@/lib/auth";

export async function GET(req: Request) {
  if (!authConfigured()) return NextResponse.redirect(new URL("/", req.url));
  redirect(await getSignInUrl());
}
