import type { Branding } from "@/lib/brand";

/** Organization logo (validated URL) for vendor-facing pages. */
export function BrandLogo({ branding, orgName, className = "h-10" }: { branding: Branding; orgName: string; className?: string }) {
  if (!branding.logoUrl) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={branding.logoUrl} alt={`${orgName} logo`} className={`${className} w-auto max-w-[12rem] object-contain`} referrerPolicy="no-referrer" data-testid="brand-logo" />;
}
