import type { Metadata } from "next";
import { Bricolage_Grotesque, DM_Sans } from "next/font/google";
import { CoachPlanProvider } from "@/components/providers/CoachPlanProvider";
import "./globals.css";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--notebook-display",
  display: "swap",
});
const body = DM_Sans({ subsets: ["latin"], display: "swap" });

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
      className={`${display.variable} ${body.className} h-full antialiased`}
    >
      <body className="min-h-full bg-canvas text-ink">
        <CoachPlanProvider>{children}</CoachPlanProvider>
      </body>
    </html>
  );
}
