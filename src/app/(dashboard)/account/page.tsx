import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { AccountForm } from "@/components/admin/account-form";
import { me } from "@/server/services/users";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await me();
  if (!user) redirect("/login");
  return (
    <>
      <PageHeader title="Account settings" subtitle={user.role === "admin" ? "You are an admin." : undefined} />
      <AccountForm name={user.name} email={user.email} hasPassword={user.hasPassword} />
    </>
  );
}
