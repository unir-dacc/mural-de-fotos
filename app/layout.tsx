import type React from "react";
import { Inter } from "next/font/google";
import "./globals.css";
import "@/styles/themes/christmas.css";
import { SeasonalExperience } from "@/components/christmas/seasonal-experience";
import { SnowGlobeLike } from "@/components/christmas/effects/snow-globe-like";
import { SeasonalProvider } from "@/components/christmas/seasonal-provider";
import { AuthProvider } from "@/context/auth-context";
import { ThemeProvider } from "@/components/theme-provider";

const inter = Inter({ subsets: ["latin"] });

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={inter.className} suppressHydrationWarning>
        <AuthProvider>
          <ThemeProvider>
            <AuthProvider>
              <SeasonalProvider>
                {children}
                <SeasonalExperience />
                <SnowGlobeLike />
              </SeasonalProvider>
            </AuthProvider>
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
