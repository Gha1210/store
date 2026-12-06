// The login page is shared by the admin and employees, so its tab title names neither area.
export const metadata = { title: { absolute: "AYLA Store | تسجيل الدخول" }, robots: { index: false } };

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
