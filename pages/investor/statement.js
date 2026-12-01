// Printable annual investor statement. "Print / Save as PDF" uses the browser's print dialog.
import Head from "next/head";
import Link from "next/link";
import { requirePortalSession } from "../../lib/portalAuth";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";
import { loadInvestorNotes } from "../../lib/investorNotesDb";
import { noteSummary, usd } from "../../lib/noteMath";

export async function getServerSideProps(context) {
  const auth = await requirePortalSession(context);
  if (!auth.props?.user) return auth;
  const thisYear = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }).slice(0, 4));
  const year = Math.min(thisYear, Math.max(2015, Number(context.query.year) || thisYear));
  // Admins can open any investor's statement with ?investor=<profile id>.
  const investorId = auth.props.user.role === "Admin" && context.query.investor ? String(context.query.investor) : auth.props.user.id;
  const { data: profile } = await getSupabaseAdmin().from("portal_profiles").select("name, email, entity_name").eq("id", investorId).maybeSingle();
  const { notes, payments } = await loadInvestorNotes(investorId);
  const asOf = year < thisYear ? `${year}-12-31` : new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });
  return { props: { year, asOf, profile: profile || { name: auth.props.user.name, email: auth.props.user.email }, notes, payments, investorQuery: investorId !== auth.props.user.id ? investorId : "" } };
}

const day = (v) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "—");

export default function Statement({ year, asOf, profile, notes, payments, investorQuery }) {
  // Notes that existed at any point in the year.
  const inScope = notes.filter((n) => n.start_date <= `${year}-12-31`);
  const rows = inScope.map((n) => {
    const upTo = (payments[n.id] || []).filter((p) => p.payment_date <= asOf);
    // A note paid off after the statement date was still outstanding at that date.
    const principalBack = upTo.filter((p) => p.status !== "Scheduled").reduce((sum, p) => sum + Number(p.principal || 0), 0);
    const asOfNote = n.status === "Paid Off" && principalBack < Number(n.principal) ? { ...n, status: "Active" } : n;
    return { note: n, s: noteSummary(asOfNote, upTo, { today: asOf, year }), yearPayments: upTo.filter((p) => p.status !== "Scheduled" && p.payment_date.startsWith(String(year))) };
  }).filter((r) => r.s.outstanding > 0 || r.yearPayments.length);
  const totals = rows.reduce((t, r) => ({ interest: t.interest + r.s.interestPaidYear, principal: t.principal + r.s.principalPaidYear, outstanding: t.outstanding + r.s.outstanding }), { interest: 0, principal: 0, outstanding: 0 });
  const q = investorQuery ? `&investor=${investorQuery}` : "";

  return (
    <main className="min-h-screen bg-white px-6 py-10 text-[#111] print:p-0">
      <Head><title>{`${year} Investor Statement | New Vine Capital`}</title></Head>
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex flex-wrap gap-3 print:hidden">
          <button onClick={() => window.print()} className="bg-[#111] px-5 py-3 text-xs font-black uppercase text-white">Print / Save as PDF</button>
          <Link href={`/investor/statement?year=${year - 1}${q}`} className="border border-[#111]/30 px-5 py-3 text-xs font-black uppercase">{year - 1}</Link>
          <Link href={`/investor/statement?year=${year + 1}${q}`} className="border border-[#111]/30 px-5 py-3 text-xs font-black uppercase">{year + 1}</Link>
          <Link href="/investor/notes" className="px-5 py-3 text-xs font-black uppercase underline">Back to My Notes</Link>
        </div>
        <div className="flex items-start justify-between border-b-2 border-[#111] pb-4">
          <div><p className="text-xl font-black">New Vine Capital</p><p className="text-sm">1500 N Grant St #7339, Denver, CO 80203 · 720-817-4277</p></div>
          <div className="text-right"><p className="text-lg font-black">{year} Investor Statement</p><p className="text-sm">{year < Number(asOf.slice(0, 4)) || asOf.endsWith("12-31") ? `Year ended Dec 31, ${year}` : `Year to date as of ${day(asOf)}`}</p></div>
        </div>
        <div className="mt-4 text-sm"><p className="font-bold">{profile.entity_name || profile.name}</p>{profile.entity_name && <p>Attn: {profile.name}</p>}<p>{profile.email}</p></div>

        <table className="mt-6 w-full text-sm">
          <tbody>
            <tr className="border-b"><td className="py-2">Interest paid in {year}</td><td className="text-right font-black">{usd(totals.interest)}</td></tr>
            <tr className="border-b"><td className="py-2">Principal returned in {year}</td><td className="text-right font-black">{usd(totals.principal)}</td></tr>
            <tr className="border-b"><td className="py-2">Principal outstanding as of {day(asOf)}</td><td className="text-right font-black">{usd(totals.outstanding)}</td></tr>
          </tbody>
        </table>

        {rows.map(({ note, s, yearPayments }) => (
          <section key={note.id} className="mt-8 break-inside-avoid">
            <p className="font-black">{note.name}</p>
            <p className="text-xs">{usd(note.principal)} at {Number(note.rate)}% · {note.payment_frequency} · {day(note.start_date)} to {day(note.maturity_date)} · {note.status}</p>
            <table className="mt-2 w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase"><th className="py-1">Date</th><th className="text-right">Interest</th><th className="text-right">Principal</th><th className="pl-4">Memo</th></tr></thead>
              <tbody>
                {yearPayments.map((p) => <tr key={p.id} className="border-b border-[#111]/10"><td className="py-1">{day(p.payment_date)}</td><td className="text-right">{usd(p.interest)}</td><td className="text-right">{usd(p.principal)}</td><td className="pl-4 text-xs">{p.memo || ""}</td></tr>)}
                {!yearPayments.length && <tr><td colSpan={4} className="py-1 text-xs">No payments in {year}.</td></tr>}
                <tr className="font-black"><td className="py-1">Total {year}</td><td className="text-right">{usd(s.interestPaidYear)}</td><td className="text-right">{usd(s.principalPaidYear)}</td><td className="pl-4 text-xs font-normal">Outstanding {usd(s.outstanding)}</td></tr>
              </tbody>
            </table>
          </section>
        ))}
        {!rows.length && <p className="mt-8 text-sm">No note activity in {year}.</p>}
        <p className="mt-10 text-xs text-[#111]/60">This statement summarizes payments recorded by New Vine Capital. It is not a tax form; any 1099 is issued separately. Your note documents control all terms. Questions: deals@newvinecapital.com.</p>
      </div>
    </main>
  );
}
