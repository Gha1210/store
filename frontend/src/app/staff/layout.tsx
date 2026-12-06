import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Sidebar from "@/components/Sidebar";
import "../admin/catalog.css";
import "../admin/orders.css";
import "../admin/dashboard.css";
import "../admin/staff.css";

export const metadata = { title: { absolute: "AYLA Store | فريق المتجر" }, robots: { index: false } };

/** The employee area. The backend checks every call again; this only picks the right screens. */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "ADMIN") redirect("/admin");
  if (session.role !== "EMPLOYEE") redirect("/login");
  return (
    <div className="shell">
      <Sidebar name={session.fullName} area="staff" />
      <main className="main">{children}</main>
    </div>
  );
}
