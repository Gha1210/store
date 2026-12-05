/** Where each role lands after logging in. Safe to import from client components. */
export function homeFor(role: string | undefined): string {
  return role === "EMPLOYEE" ? "/staff" : "/admin";
}
