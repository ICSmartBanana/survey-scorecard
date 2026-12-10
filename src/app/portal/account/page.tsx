import { requireVendorUser } from "@/lib/auth";
import { parsePreferences } from "@/lib/preferences";
import { PortalShell } from "@/components/portal-shell";
import { PreferencesForm } from "@/components/preferences-form";

export default async function PortalAccountPage() {
  const u = await requireVendorUser();
  return (
    <PortalShell u={u}>
      <h1 className="mb-4 text-4xl">My settings</h1>
      <PreferencesForm initial={parsePreferences(u.preferences)} />
    </PortalShell>
  );
}
