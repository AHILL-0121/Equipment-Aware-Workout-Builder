import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import { CoachPlanProvider } from "@/components/providers/CoachPlanProvider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans-display",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-code",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "CoachPlan • Equipment-Aware Personal Training Workout Builder",
  description:
    "Safety-gated, equipment-aware personal training workout builder with human-in-the-loop trainer sign-off.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#F7F6F2] text-[#14181F] font-sans">
        <CoachPlanProvider>{children}</CoachPlanProvider>
      </body>
    </html>
  );
}
