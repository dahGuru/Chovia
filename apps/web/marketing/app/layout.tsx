import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const manrope = localFont({
  src: [
    { path: "./fonts/Manrope-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/Manrope-Medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/Manrope-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/Manrope-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CHOVIA — Food around you. Made easy.",
  description:
    "CHOVIA connects neighborhood kitchens, verified delivery riders, and hungry customers through one reliable local food-delivery platform.",
  openGraph: {
    title: "CHOVIA — Food around you. Made easy.",
    description:
      "Discover local restaurants, follow kitchen and delivery updates, and explore the CHOVIA partner platform.",
    type: "website",
    locale: "en_NG",
  },
  twitter: {
    card: "summary",
    title: "CHOVIA — Food around you. Made easy.",
    description:
      "Discover local restaurants, follow kitchen and delivery updates, and explore the CHOVIA partner platform.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={manrope.variable}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
