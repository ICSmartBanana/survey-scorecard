import { requireUser } from "@/lib/auth";
import { parsePreferences } from "@/lib/preferences";
import { PageHeader } from "@/components/ui";
import { PreferencesForm } from "@/components/preferences-form";

export default async function AccountPage() {
  const u = await requireUser();
  return (
    <>
      <PageHeader title="My settings" subtitle={`${u.name} · ${u.email} — these settings are just for you.`} />
      <PreferencesForm initial={parsePreferences(u.preferences)} />
    </>
  );
}
