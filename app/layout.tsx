import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aria | Aura Skincare support",
  description: "A voice agent that answers customer calls for Aura Skincare.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
