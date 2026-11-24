import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Assay — vendor data you can trust",
  description: "Collect, verify and rate vendor data with dynamic surveys and AI document extraction.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
