import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { StudyProvider } from "@/components/StudyProvider";
import { Header } from "@/components/Header";
import { BottomTabBar } from "@/components/BottomTabBar";
import { ToastProvider } from "@/components/Toast";
import { CommandPalette } from "@/components/CommandPalette";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import { ReminderService } from "@/components/ReminderService";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "StudySprint — Know where your study time goes",
  description:
    "StudySprint turns daily study logs into clear feedback: a 7-day dashboard, flashcards with spaced repetition, a Pomodoro focus timer, an AI study coach, AI-generated flashcards and study plans, deep insights and goal tracking. No login needed.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "StudySprint",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4f46e5",
};

// Applied before first paint so a dark-theme user never sees a white flash.
// Mirrors the theme logic in StudyProvider (settings.theme inside the one
// localStorage snapshot); worst case on a corrupt snapshot is the light theme.
const themeInitScript = `
try {
  var raw = window.localStorage.getItem('studysprint.v1');
  if (raw) {
    var theme = JSON.parse(raw) && JSON.parse(raw).settings && JSON.parse(raw).settings.theme;
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    }
  }
} catch (e) {}
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-background">
        <ToastProvider>
          <StudyProvider>
            {/* The header never gets in the way of the core - it is pure chrome. */}
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:px-4 focus:py-2 focus:text-indigo-600"
            >
              Skip to content
            </a>
            <Header />
            <main
              id="main"
              className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-4 sm:px-6 md:pb-10 print:pb-4"
            >
              {children}
            </main>
            <BottomTabBar />
            <CommandPalette />
            {/* Wave 3: the daily study reminder scheduler. Renders nothing. */}
            <ReminderService />
          </StudyProvider>
        </ToastProvider>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
