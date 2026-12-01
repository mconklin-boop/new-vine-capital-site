import { useEffect, useState } from "react";

// Lender for a deal, chosen when it comes in: New Vine Capital or a lending partner.
// Picking a partner sends them the deal summary; the title file takes its lender from here.
export default function AssignLender({ dealId, compact = false, onChange }) {
  const [partners, setPartners] = useState(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/portal/admin/lending-partners").then((r) => r.json()),
      fetch(`/api/portal/admin/partner-matches?dealId=${dealId}`).then((r) => r.json()),
    ]).then(([p, m]) => {
      setPartners((p.partners || []).filter((x) => x.active));
      setValue(m.assigned || "");
    }).catch(() => setPartners([]));
  }, [dealId]);

  async function choose(choice) {
    const previous = value;
    setValue(choice); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/portal/admin/partner-matches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "assign", dealId, choice }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      setMessage(data.message);
      onChange?.(data);
    } catch (e) {
      setValue(previous); setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (partners === null) return <p className="text-xs text-white/50">Loading lenders...</p>;
  return (
    <div className={compact ? "grid gap-1" : "grid gap-2"}>
      <label className="grid gap-1 text-xs font-black uppercase tracking-wide text-white/55">Lender for this deal
        <select value={value} onChange={(e) => choose(e.target.value)} disabled={busy} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm normal-case text-white disabled:opacity-50">
          <option value="">Not assigned yet</option>
          <option value="nvc">New Vine Capital (in-house)</option>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.company}{p.agreement_on_file ? "" : " (no agreement on file)"}</option>)}
        </select>
      </label>
      {message && <p className="text-xs text-white/60">{message}</p>}
    </div>
  );
}
