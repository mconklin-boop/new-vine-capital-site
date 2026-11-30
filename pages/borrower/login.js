import Link from "next/link";
import { useState } from "react";
import BorrowerLayout from "../../components/BorrowerLayout";
import { getPortalSession, homeForRole } from "../../lib/portalAuth";

export async function getServerSideProps({ req, res }) {
  const user = await getPortalSession(req, res, { allowBorrower: true });
  if (user) return { redirect: { destination: user.role === "Borrower" ? "/borrower" : homeForRole(user.role), permanent: false } };
  return { props: {} };
}

const inputClass = "w-full border border-white/15 bg-white px-4 py-4 text-[#050605]";

export default function BorrowerLogin() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("login");
  const [notice, setNotice] = useState("");

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      if (mode === "reset") {
        await fetch("/api/borrower/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.email }) });
        setNotice("If that email has a borrower portal, a reset link is on its way.");
        return;
      }
      const response = await fetch("/api/portal/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Login failed");
      window.location.href = data.redirect || "/borrower";
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BorrowerLayout>
      <section className="mx-auto max-w-xl border border-white/10 bg-[#111613] p-8">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#d5ad62]">New Vine Capital</p>
        <h1 className="mt-3 font-serif text-4xl">{mode === "reset" ? "Reset Password" : "Borrower Portal Login"}</h1>
        <p className="mt-3 text-white/65">Track your deal, upload documents, view fees and message our team.</p>
        <form onSubmit={submit} className="mt-8 grid gap-5">
          <label className="grid gap-2 text-sm font-bold uppercase tracking-wide text-white/75">Email
            <input type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
          </label>
          {mode === "login" && (
            <label className="grid gap-2 text-sm font-bold uppercase tracking-wide text-white/75">Password
              <input type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputClass} />
            </label>
          )}
          {error && <p className="text-sm font-bold text-[#ffb6a9]">{error}</p>}
          {notice && <p className="text-sm font-bold text-[#9be3b4]">{notice}</p>}
          <button disabled={busy} className="bg-[#d5ad62] px-6 py-4 text-sm font-black uppercase text-[#11100b] disabled:opacity-60">{busy ? "Please wait" : mode === "reset" ? "Send Reset Link" : "Log In"}</button>
        </form>
        <div className="mt-6 flex flex-wrap justify-between gap-3 text-sm text-white/60">
          <button type="button" onClick={() => { setMode(mode === "login" ? "reset" : "login"); setError(""); setNotice(""); }} className="hover:text-[#d5ad62]">{mode === "login" ? "Forgot password?" : "Back to login"}</button>
          <Link href="/submit-deal" className="hover:text-[#d5ad62]">Submit a new deal</Link>
        </div>
      </section>
    </BorrowerLayout>
  );
}
