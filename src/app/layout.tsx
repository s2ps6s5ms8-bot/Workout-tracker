import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { APPLE_TOUCH_ICON_DATA_URI } from "./apple-touch-icon-data";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Trainz",
  applicationName: "Trainz",
  description: "Log workouts, review past sessions, and track personal bests.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png", sizes: "32x32" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/favicon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Trainz",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0A0B0E",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href={APPLE_TOUCH_ICON_DATA_URI}
        />
        <link
          rel="apple-touch-icon-precomposed"
          sizes="180x180"
          href={APPLE_TOUCH_ICON_DATA_URI}
        />
      </head>
      <body className={geistSans.variable}>{children}</body>
    </html>
  );
}
