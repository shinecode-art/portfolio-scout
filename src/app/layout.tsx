import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Portfolio Scout",
  description: "Discover and study developer portfolios from the GitHub community.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-6 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-foreground text-background text-sm">◎</span>
              Portfolio Scout
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <Link href="/" className="rounded-md px-3 py-1.5 text-muted hover:bg-surface hover:text-foreground">
                Gallery
              </Link>
              <Link href="/states" className="rounded-md px-3 py-1.5 text-muted hover:bg-surface hover:text-foreground">
                US &amp; EU
              </Link>
              <Link href="/crawl" className="rounded-md px-3 py-1.5 text-muted hover:bg-surface hover:text-foreground">
                Crawl
              </Link>
            </nav>
          </div>
        </header>
        <div className="flex-1">{children}</div>
      </body>
    </html>
  );
}
