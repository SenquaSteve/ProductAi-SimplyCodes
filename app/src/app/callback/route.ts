import { NextResponse } from "next/server";
import { handleAuth } from "@workos-inc/authkit-nextjs";
import { authConfigured } from "@/lib/auth";

const handler = handleAuth({ returnPathname: "/" });

export async function GET(...args: Parameters<typeof handler>) {
  if (!authConfigured()) return NextResponse.redirect(new URL("/", args[0].url));
  return handler(...args);
}
