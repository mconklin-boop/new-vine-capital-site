// Lending partner deal review: anonymized summary with Interested / Pass. No login; the
// private token in the email link identifies the partner and deal.
import Head from "next/head";
import { useState } from "react";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";
import { dealSummaryRows } from "../../lib/partnerMatching";

export async function getServerSideProps({ params }) {
  const supabase = getSupabaseAdmin();
  const { data: match } = await supabase.from("partner_deal_matches").select("status, response_note, lending_partners(company), deal_submissions(*)").eq("token", String(params.token)).maybeSingle();
  if (!match) return { notFound: true };
  return { props: { token: String(params.token), company: match.lending_partners?.company || "", status: match.status, rows: dealSummaryRows(match.deal_submissions) } };
}

export default function PartnerDeal({ token, company, status: initialStatus, rows }) {
  const [status, setStatus] = useState(initialStatus);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const answered = ["Interested", "Passed", "Package Sent", "Funded"].includes(status);

  async function respond(answer) {
    setBusy(answer); setError("");
    try {
      const response = await fetch("/api/partner/respond", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, answer, note }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Something went wrong");
      setStatus(data.status);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="min-h-screen bg-[#050605] px-5 py-12 text-white">
      <Head><title>Deal Review | New Vine Capital</title><meta name="robots" content="noindex" /></Head>
      <div className="mx-auto max-w-2xl">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-[#d5ad62]">New Vine Capital · Lending Partner Deal</p>
        <h1 className="mt-3 text-3xl font-black">{rows.find(([k]) => k === "Program")?.[1] || "Deal"} for {company}</h1>
        <p className="mt-2 text-sm text-white/60">Borrower details and the full file are shared once you confirm interest. Borrower-provided information, not verified.</p>
        <table className="mt-6 w-full border border-white/10 text-sm">
          <tbody>{rows.map(([k, v]) => <tr key={k} className="border-b border-white/10"><td className="px-4 py-2 text-white/55">{k}</td><td className="px-4 py-2 font-bold">{v}</td></tr>)}</tbody>
        </table>
        {answered ? (
          <p className="mt-6 border border-[#d5ad62]/40 bg-[#d5ad62]/10 p-4 font-bold text-[#f0d99a]">
            {status === "Passed" ? "Thanks, we have recorded that you passed on this deal." : status === "Interested" ? "Thanks! New Vine Capital will send you the full file shortly." : "The full file has been sent to you. Check your email."}
          </p>
        ) : (
          <div className="mt-6 grid gap-3">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Optional note: indicative terms, questions, or why you are passing" className="w-full border border-white/15 bg-[#0b0e0c] px-4 py-3 text-sm text-white" />
            <div className="flex gap-3">
              <button onClick={() => respond("Interested")} disabled={Boolean(busy)} className="bg-[#d5ad62] px-6 py-3 text-sm font-black uppercase text-[#11100b] disabled:opacity-60">{busy === "Interested" ? "Sending..." : "Interested"}</button>
              <button onClick={() => respond("Passed")} disabled={Boolean(busy)} className="border border-white/20 px-6 py-3 text-sm font-black uppercase text-white/80 disabled:opacity-60">{busy === "Passed" ? "Sending..." : "Pass"}</button>
            </div>
            {error && <p className="text-sm font-bold text-[#ffb6a9]">{error}</p>}
          </div>
        )}
        <p className="mt-10 text-xs text-white/40">Questions? deals@newvinecapital.com | 720-817-4277. Confidential: for evaluating this loan only.</p>
      </div>
    </main>
  );
}
