import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Sidebar from "@/components/Sidebar";
import "./catalog.css";
import "./orders.css";
import "./dashboard.css";
import "./staff.css";
import "./finance.css";

export const metadata = { title: { absolute: "AYLA Store | الإدارة" }, robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "EMPLOYEE") redirect("/staff");
  if (session.role !== "ADMIN") redirect("/login");
  return (
    <div className="shell">
      <Sidebar name={session.fullName} area="admin" />
      <main className="main">{children}</main>
    </div>
  );
}
