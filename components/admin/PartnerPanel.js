import { useEffect, useState } from "react";
import AssignLender from "./AssignLender";

const tone = { Sent: "text-white/70", Interested: "text-[#9be3b4]", Passed: "text-white/40", "Package Sent": "text-[#f0d99a]", Funded: "text-[#9be3b4]", "Email Failed": "text-[#ffb6a9]" };

export default function PartnerPanel({ dealId }) {
  const [rows, setRows] = useState(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    fetch(`/api/portal/admin/partner-matches?dealId=${dealId}`).then((r) => r.json()).then((d) => { setRows(d.rows || []); setConsent(Boolean(d.consent)); if (d.error) setMessage(d.error); }).catch(() => setRows([]));
  }, [dealId]);

  async function act(body, key) {
    setBusy(key); setMessage("");
    try {
      const response = await fetch("/api/portal/admin/partner-matches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId, ...body }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      setRows(data.rows); setConsent(Boolean(data.consent)); setMessage(data.message);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy("");
    }
  }

  if (rows === null) return <p className="text-sm text-white/50">Loading partners...</p>;
  if (!rows.length) return <div className="grid gap-3"><AssignLender dealId={dealId} /><p className="text-sm text-white/50">No active lending partners yet. Add them under Lending Partners.</p></div>;
  const visible = showAll ? rows : rows.filter((r) => r.record || r.match);

  return (
    <div className="grid gap-3">
      <AssignLender dealId={dealId} onChange={() => fetch(`/api/portal/admin/partner-matches?dealId=${dealId}`).then((r) => r.json()).then((d) => d.rows && setRows(d.rows))} />
      {!consent && <p className="text-xs text-[#f0d99a]">Borrower did not check the partner-sharing consent box. Summaries are fine; get consent before sending the full file.</p>}
      {visible.map(({ partner, match, reasons, record }) => (
        <div key={partner.id} className="flex flex-wrap items-center justify-between gap-3 border border-white/10 p-3 text-sm">
          <div>
            <p className="font-bold">{partner.company} {record ? <span className={`ml-2 text-xs font-black uppercase ${tone[record.status] || ""}`}>{record.status}</span> : <span className={`ml-2 text-xs font-black uppercase ${match ? "text-[#9be3b4]" : "text-white/40"}`}>{match ? "Match" : "No match"}</span>}</p>
            {reasons.length > 0 && <p className="text-xs text-white/50">{reasons.join(" · ")}</p>}
            {record?.response_note && <p className="text-xs text-white/70">“{record.response_note}”</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {(!record || ["Sent", "Email Failed"].includes(record.status)) && <button onClick={() => act({ action: "send", partnerId: partner.id }, partner.id)} disabled={Boolean(busy)} className="border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/80 disabled:opacity-50">{busy === partner.id ? "Sending..." : record ? "Resend Summary" : "Send Summary"}</button>}
            {record && ["Interested", "Package Sent"].includes(record.status) && <button onClick={() => act({ action: "package", matchId: record.id }, record.id)} disabled={Boolean(busy) || !consent} className="bg-[#d5ad62] px-3 py-2 text-xs font-black uppercase text-[#11100b] disabled:opacity-50">{busy === record.id ? "Sending..." : record.status === "Package Sent" ? "Resend Full File" : "Send Full File"}</button>}
            {record && ["Interested", "Package Sent"].includes(record.status) && <button onClick={() => act({ action: "status", matchId: record.id, status: "Funded" }, `f${record.id}`)} disabled={Boolean(busy)} className="border border-[#9be3b4]/50 px-3 py-2 text-xs font-black uppercase text-[#9be3b4] disabled:opacity-50">Mark Funded</button>}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button onClick={() => setShowAll(!showAll)} className="text-xs font-black uppercase text-[#d5ad62]">{showAll ? "Show matches only" : `Show all partners (${rows.length})`}</button>
        {message && <p className="text-xs font-bold text-white/70">{message}</p>}
      </div>
    </div>
  );
}
