import Link from "next/link";
import { useState } from "react";
import SiteFooter from "../../components/SiteFooter";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      // Borrower accounts get a reset email; the response never reveals whether an account exists.
      await fetch("/api/borrower/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    } finally {
      setSent(true);
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#050605] text-white">
      <main className="grid min-h-screen place-items-center px-5 py-16">
        <section className="w-full max-w-2xl border border-white/10 bg-[#111613] p-8 shadow-2xl shadow-black/40">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#d5ad62]">New Vine Capital</p>
          <h1 className="mt-3 font-serif text-5xl">Forgot Password</h1>

          <h2 className="mt-8 text-lg font-black">Borrowers</h2>
          {sent ? (
            <p className="mt-2 leading-7 text-white/70">If that email has a borrower account, a reset link is on its way. Check your inbox and spam folder.</p>
          ) : (
            <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email you submitted your deal with" autoComplete="email" className="bg-white px-4 py-4 text-[#050605]" />
              <button disabled={busy} className="bg-[#d5ad62] px-6 py-4 text-sm font-black uppercase text-[#11100b] disabled:opacity-60">{busy ? "Sending..." : "Email Reset Link"}</button>
            </form>
          )}

          <h2 className="mt-10 text-lg font-black">Investors</h2>
          <p className="mt-2 leading-7 text-white/70">For security, investor password resets are handled by New Vine Capital Investor Relations. Contact the team to verify your identity and get a secure reset invitation.</p>
          <div className="mt-4 grid gap-2 text-white/70"><p><strong className="text-white">Email:</strong> deals@newvinecapital.com</p><p><strong className="text-white">Phone:</strong> 720-460-0337</p></div>

          <Link href="/investor-portal" className="mt-8 inline-flex bg-[#d5ad62] px-6 py-4 text-sm font-black uppercase text-[#11100b]">Back to Login</Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
