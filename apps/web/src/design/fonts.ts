import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";

/**
 * IBM Plex, downloaded at build time and served from the app itself (no request to Google
 * from the phone). Exposed as CSS variables that design/tokens.css builds --font-ui and
 * --font-code from.
 */
export const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
  display: "swap",
});

export const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});
