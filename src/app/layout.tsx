import { Geist, Geist_Mono } from "next/font/google";
import type { Metadata } from "next";
import { Providers } from "./providers";
import "./globals.css";
// Estilos visuales y fondos de las preferencias (generado: npm run css:preferencias).
import "./preferencias.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "One2notify",
  icons: {
    icon: "/assets/img/logotip.jpeg",
    // Si tienes apple-touch-icon u otros, van aquí
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200" />
        {/* Paleta de la entidad y fondo de las preferencias antes del primer
            dibujo (public/tema-entidad.js). Tiene que bloquear el análisis:
            con next/script (incluso beforeInteractive) Next lo encola y corre
            después de pintar, y se ve un parpadeo con el fondo anterior. Es un
            archivo propio de ~3 KB sin dependencias. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/tema-entidad.js" />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
