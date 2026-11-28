import type { Metadata, Viewport } from "next";
import { plexMono, plexSans } from "@/design/fonts";
import "./globals.css";

/**
 * Add to Home Screen (there is no App Store app): the manifest names the app and its icons;
 * iOS reads apple-touch-icon and the apple-mobile-web-app tags instead. The icons are
 * full squares because iOS rounds the corners itself.
 *
 * The manifest has no start_url on purpose: the icon must open the address that was
 * showing, /?t=<token>, because a home-screen app has storage of its own and the saved
 * address is the only way the token reaches it (core/session/token.ts). start_url "/"
 * made the icon open on "No computer linked yet".
 */
export const metadata: Metadata = {
  title: "Tether",
  description: "Edit the code on your computer from your phone.",
  manifest: "/manifest.webmanifest",
  applicationName: "Tether",
  // Only the title, not appleWebApp: that always adds a status-bar-style tag, and with
  // black-translucent iOS reports the screen short by the status bar's height, which left an
  // empty band under the bottom bar (core/viewport.ts sizes the app from that height).
  // Without the tag the home-screen app looks as it did before the manifest.
  other: { "apple-mobile-web-app-title": "Tether" },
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
