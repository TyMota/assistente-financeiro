import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AppDataProvider } from "@/contexts/AppDataContext";
import { AssistantProvider } from "@/contexts/AssistantContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ToastProvider } from "@/contexts/ToastContext";
import "./globals.css";

// Tipografia do guia da marca, reduzida a latim (cerca de 25 KB por peso)
const dejavu = localFont({
  src: [
    { path: "../fonts/dejavu-sans-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/dejavu-sans-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-dejavu",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Papi Finanças", template: "%s · Papi Finanças" },
  description: "O caos tem gerente. Lance gastos conversando e deixe o Papi de olho na conta.",
  applicationName: "Papi Finanças",
  icons: {
    icon: [{ url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "PAPI" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#081F38",
};

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('papi-theme');
    var dark = t === 'dark' || ((!t || t === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={dejavu.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-[100dvh] antialiased">
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <AppDataProvider>
                <AssistantProvider>{children}</AssistantProvider>
              </AppDataProvider>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
