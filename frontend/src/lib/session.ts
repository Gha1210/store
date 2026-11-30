import { cookies } from "next/headers";
import { BACKEND_URL, TOKEN_COOKIE } from "./backend";

export type Session = { id: number; fullName: string; phone: string; role: string };

/** Server-side: who is logged in? Asks the backend, which re-checks the user in the database. */
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as Session;
  } catch {
    return null;
  }
}
