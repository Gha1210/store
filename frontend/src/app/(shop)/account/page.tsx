import type { Metadata } from "next";
import AccountView from "@/components/shop/AccountView";
import AuthForms from "@/components/shop/AuthForms";
import { getCustomer, one } from "@/lib/shop-server";

export const metadata: Metadata = { title: "حسابي", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AccountPage({ searchParams }: Props) {
  const customer = await getCustomer();
  const next = one((await searchParams).next);
  // only our own pages, never an outside address
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/account";
  return customer ? <AccountView customer={customer} /> : <AuthForms next={safeNext} />;
}
