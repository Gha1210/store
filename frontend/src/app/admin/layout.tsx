import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Sidebar from "@/components/Sidebar";
import "./catalog.css";
import "./orders.css";
import "./dashboard.css";
import "./staff.css";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") redirect("/login");
  return (
    <div className="shell">
      <Sidebar name={session.fullName} />
      <main className="main">{children}</main>
    </div>
  );
}
