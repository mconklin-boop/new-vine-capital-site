import Link from "next/link";
import PortalLayout from "../../components/PortalLayout";
import { requirePortalSession } from "../../lib/portalAuth";
import { loadInvestorNotes } from "../../lib/investorNotesDb";
import { portfolioSummary, usd } from "../../lib/noteMath";

export async function getServerSideProps(context) {
  const auth = await requirePortalSession(context);
  if (!auth.props?.user) return auth;
  const { notes, payments } = await loadInvestorNotes(auth.props.user.id);
  return { props: { user: auth.props.user, notes, payments, today: new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" }) } };
}

const day = (v) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "—");
const tone = { Active: "text-[#9be3b4]", Extended: "text-[#f0d99a]", "Paid Off": "text-white/50", Default: "text-[#ffb6a9]", Cancelled: "text-white/40" };

function Stat({ label, value, detail }) {
  return <div className="border border-white/10 bg-[#111613] p-5"><p className="text-xs font-black uppercase tracking-wide text-white/50">{label}</p><p className="mt-2 text-2xl font-black">{value}</p>{detail && <p className="mt-1 text-xs text-white/45">{detail}</p>}</div>;
}

export default function InvestorNotes({ user, notes, payments, today }) {
  const year = Number(today.slice(0, 4));
  const p = portfolioSummary(notes, payments, { today, year });
  return (
    <PortalLayout user={user} title="My Notes">
      <section className="grid gap-4 md:grid-cols-4">
        <Stat label="Principal outstanding" value={usd(p.outstanding)} detail={`${p.activeCount} active note${p.activeCount === 1 ? "" : "s"}`} />
        <Stat label="Weighted rate" value={`${p.weightedRate}%`} detail="Across active notes" />
        <Stat label="Est. monthly interest" value={usd(p.monthlyIncome)} detail="At current balances" />
        <Stat label={`Interest paid ${year}`} value={usd(p.interestPaidYear)} detail={`${usd(p.interestPaid)} all time`} />
      </section>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`/investor/statement?year=${year}`} className="border border-[#d5ad62] px-4 py-3 text-xs font-black uppercase text-[#d5ad62]">{year} Statement</Link>
        <Link href={`/investor/statement?year=${year - 1}`} className="border border-white/20 px-4 py-3 text-xs font-black uppercase text-white/70">{year - 1} Statement</Link>
      </div>

      <section className="mt-6 grid gap-5">
        {p.rows.map(({ note, outstanding, interestPaid, principalPaid, nextPayment, nextAmount, daysToMaturity }) => (
          <article key={note.id} className="border border-white/10 bg-[#111613] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-black">{note.name}</p>
                <p className="text-sm text-white/60">{usd(note.principal)} at {Number(note.rate)}% · {note.payment_frequency} · {day(note.start_date)} to {day(note.maturity_date)}</p>
              </div>
              <span className={`text-xs font-black uppercase ${tone[note.status] || ""}`}>{note.status}</span>
            </div>
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
              <div><p className="text-white/50">Outstanding</p><p className="font-black">{usd(outstanding)}</p></div>
              <div><p className="text-white/50">Interest paid</p><p className="font-black">{usd(interestPaid)}</p></div>
              <div><p className="text-white/50">Principal returned</p><p className="font-black">{usd(principalPaid)}</p></div>
              <div><p className="text-white/50">Next payment</p><p className="font-black">{nextPayment ? `${day(nextPayment)}${nextAmount ? ` · ${usd(nextAmount)} est.` : ""}` : "—"}</p>{daysToMaturity !== null && outstanding > 0 && <p className="text-xs text-white/45">{daysToMaturity >= 0 ? `${daysToMaturity} days to maturity` : `${-daysToMaturity} days past maturity`}</p>}</div>
            </div>
            {(payments[note.id] || []).length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-xs uppercase text-white/45"><tr><th className="py-2">Date</th><th>Interest</th><th>Principal</th><th>Status</th><th>Memo</th></tr></thead>
                  <tbody>{[...payments[note.id]].reverse().map((pay) => <tr key={pay.id} className="border-t border-white/10"><td className="py-2">{day(pay.payment_date)}</td><td>{usd(pay.interest)}</td><td>{usd(pay.principal)}</td><td>{pay.status}</td><td className="text-white/60">{pay.memo || ""}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </article>
        ))}
        {!notes.length && <p className="border border-white/10 bg-[#111613] p-6 text-white/60">No notes are on file for your account yet. Funded investments will appear here.</p>}
      </section>
      <p className="mt-6 text-xs text-white/40">Estimates assume simple interest at the stated rate on the current balance. Your note documents control all terms.</p>
    </PortalLayout>
  );
}
