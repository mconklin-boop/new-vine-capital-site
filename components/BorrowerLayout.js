import Head from "next/head";
import Image from "next/image";
import Link from "next/link";

export default function BorrowerLayout({ user, title, children }) {
  return (
    <div className="min-h-screen bg-[#050605] text-white">
      <Head><title>{title ? `${title} | ` : ""}Borrower Portal | New Vine Capital</title><meta name="robots" content="noindex" /></Head>
      <header className="border-b border-white/10 bg-[#050605]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/borrower" className="flex items-center gap-3">
            <Image src="/logo.png" alt="New Vine Capital" width={56} height={56} className="h-14 w-14 object-contain" />
            <span className="text-xs font-black uppercase tracking-[0.18em] text-[#d5ad62]">Borrower Portal</span>
          </Link>
          {user && (
            <div className="flex items-center gap-4 text-xs font-black uppercase">
              <Link href="/borrower" className="text-white/70 hover:text-[#d5ad62]">My Deals</Link>
              <Link href="/borrower/new-deal" className="bg-[#d5ad62] px-4 py-2 text-[#11100b]">New Deal</Link>
              <span className="hidden text-white/50 md:inline">{user.name}</span>
              <a href="/api/portal/logout?to=borrower" className="border border-white/20 px-4 py-2 text-white/70 hover:border-[#d5ad62]">Log Out</a>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10">
        {title && <h1 className="font-serif text-4xl md:text-5xl">{title}</h1>}
        {children}
      </main>
      <footer className="border-t border-white/10 px-5 py-8 text-center text-xs leading-6 text-white/45">
        New Vine Capital · deals@newvinecapital.com · 720-817-4277<br />Business-purpose financing only. Nothing in this portal is a loan approval or commitment until approved in writing.
      </footer>
    </div>
  );
}
