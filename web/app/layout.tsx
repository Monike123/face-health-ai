import type { Metadata, Viewport } from "next";
import { Space_Grotesk } from "next/font/google";
import Providers from "./Providers";
import "./globals.css";

const grotesk = Space_Grotesk({
  variable: "--font-grotesk",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "FaceHealth AI",
  description: "A 30-second wellness face scan. Wellness use only.",
  applicationName: "FaceHealth AI",
  appleWebApp: { capable: true, title: "FaceHealth AI", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={grotesk.variable}>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
