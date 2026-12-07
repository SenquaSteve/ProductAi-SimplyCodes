import { NextResponse } from "next/server";
import { handleAuth } from "@workos-inc/authkit-nextjs";
import { authConfigured } from "@/lib/auth";

const handler = handleAuth({
  returnPathname: "/",
  // An abandoned or expired sign-in goes back to the gift list with a notice, not to a raw error page.
  onError: async ({ request }) => NextResponse.redirect(new URL("/?signin=failed", request.url)),
});

export async function GET(...args: Parameters<typeof handler>) {
  if (!authConfigured()) return NextResponse.redirect(new URL("/", args[0].url));
  return handler(...args);
}
