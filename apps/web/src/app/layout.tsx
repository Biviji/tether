import type { Metadata, Viewport } from "next";
import { plexMono, plexSans } from "@/design/fonts";
import "./globals.css";

/**
 * Add to Home Screen (there is no App Store app): the manifest names the app and its icons;
 * iOS reads apple-touch-icon and the apple-mobile-web-app tags instead. The icons are
 * full squares because iOS rounds the corners itself.
 */
export const metadata: Metadata = {
  title: "Tether",
  description: "Edit the code on your computer from your phone.",
  manifest: "/manifest.webmanifest",
  applicationName: "Tether",
  // The app draws behind the status bar (viewportFit cover, --safe-top), with white status text.
  appleWebApp: { capable: true, title: "Tether", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,          // iOS would zoom in on every focused field smaller than 16px
  viewportFit: "cover",
  themeColor: "#13151a",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
