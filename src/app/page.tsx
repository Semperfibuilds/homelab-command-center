// SPDX-License-Identifier: MIT
import { cookies } from "next/headers";
import { CommandCenter } from "@/components/CommandCenter";
import { LoginWall } from "@/components/LoginWall";
import { getAuthState, SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const auth = getAuthState();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const authenticated =
    auth.configured && verifySessionToken(token, auth.sessionSecret);

  if (!authenticated) {
    return <LoginWall needsBootstrap={auth.needsBootstrap} />;
  }

  return <CommandCenter />;
}
