import { useState } from "react";
import { DECISIONS } from "../../lib/underwriting";
import { feePackage, VALUATION_TYPES } from "../../lib/fees";

function formatDate(value) {
  return value ? new Date(value).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" }) : "";
}

export default function FeePanel({ item, onSaved }) {
  const pkg = feePackage(item.product, item.form_data || {}, item.valuation_type);
  const [valuation, setValuation] = useState(pkg.valuationType);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [appraisalPrice, setAppraisalPrice] = useState("");
  if (!pkg.applicable) return null;
  const status = item.fee_status || "Not Requested";
  const requested = status !== "Not Requested";
  const items = requested && Array.isArray(item.fee_items) && item.fee_items.length ? item.fee_items : feePackage(item.product, item.form_data || {}, valuation).items;

  async function act(body, label) {
    setBusy(label); setMessage("");
    try {
      const response = await fetch("/api/portal/admin/deal-fees", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, ...body }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Action failed");
      if (data.submission) onSaved(data.submission);
      setMessage(data.message || "Done");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy("");
    }
  }

  const tone = status === "Paid" ? "border-[#3f8f5f]/60 bg-[#3f8f5f]/10" : requested ? "border-[#d5ad62]/60 bg-[#d5ad62]/10" : "border-white/10 bg-[#050605]";
  return (
    <div className={`mt-6 border p-5 ${tone}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-black uppercase tracking-wide text-[#d5ad62]">Underwriting fees · {status}</p>
        {item.fee_paid_at ? <p className="text-xs text-white/55">All paid {formatDate(item.fee_paid_at)}</p> : item.fee_requested_at ? <p className="text-xs text-white/55">Requested {formatDate(item.fee_requested_at)}</p> : null}
      </div>
      {item.product === "dscr" && !requested && (
        <label className="mt-4 grid max-w-md gap-2 text-xs font-black uppercase tracking-wide text-white/55">Valuation
          <select value={valuation} onChange={(e) => setValuation(e.target.value)} className="border border-white/15 bg-[#050605] px-3 py-2 text-sm normal-case text-white">{Object.entries(VALUATION_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
        </label>
      )}
      <ul className="mt-4 grid gap-2">
        {items.map((fee) => (
          <li key={fee.key} className="flex flex-wrap items-center justify-between gap-3 border border-white/10 bg-[#050605]/60 px-4 py-3 text-sm">
            <span><strong>{fee.label}</strong> <span className="text-white/60">· {fee.amount ? `$${fee.amount}` : "billed by provider"} · {fee.atClosing ? "settlement statement" : `paid to ${fee.payee}`}</span>{fee.invoiceUrl && <a href={fee.invoiceUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-xs font-black uppercase text-[#d5ad62] hover:underline">Invoice</a>}</span>
            {fee.atClosing ? (
              <span className="text-xs font-black uppercase text-white/50">Collected at closing</span>
            ) : requested ? (
              <label className="flex items-center gap-2 text-xs font-black uppercase text-white/70">
                <input type="checkbox" checked={Boolean(fee.paid)} disabled={!!busy} onChange={(e) => act({ action: "mark", key: fee.key, paid: e.target.checked }, fee.key)} /> Paid
              </label>
            ) : null}
            {requested && fee.key === "appraisal" && !fee.paid && !fee.invoiceId && (
              <span className="flex w-full flex-wrap items-center gap-2">
                <input value={appraisalPrice} onChange={(e) => setAppraisalPrice(e.target.value)} inputMode="decimal" placeholder="Marked-up price $" className="w-40 border border-white/15 bg-[#050605] px-3 py-2 text-sm text-white" />
                <button onClick={() => act({ action: "appraisal-invoice", amount: appraisalPrice }, "appraisal")} disabled={!!busy || !appraisalPrice} className="bg-[#d5ad62] px-3 py-2 text-xs font-black uppercase text-[#11100b] disabled:opacity-50">{busy === "appraisal" ? "Sending" : "Send Appraisal Invoice"}</button>
                <span className="text-xs text-white/50">Creates the invoice in True Point's Stripe; Stripe emails the borrower.</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {status !== "Paid" && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button onClick={() => act({ action: "request", valuationType: valuation }, "request")} disabled={!!busy} className="bg-[#d5ad62] px-4 py-3 text-xs font-black uppercase text-[#11100b] disabled:opacity-50">{busy === "request" ? "Sending" : requested ? "Resend Fee Email" : "Send Fee Request"}</button>
          {requested && items.some((f) => f.invoiceId && !f.paid) && <button onClick={() => act({ action: "sync" }, "sync")} disabled={!!busy} className="border border-white/20 px-4 py-3 text-xs font-black uppercase text-white/70 disabled:opacity-50">{busy === "sync" ? "Checking" : "Check Payment"}</button>}
          {!requested && item.screen_decision !== DECISIONS.PASS && <span className="text-xs text-[#f0d99a]">Screen result is {item.screen_decision}. Confirm the deal fits first.</span>}
        </div>
      )}
      {message && <p className="mt-3 text-xs text-white/60">{message}</p>}
    </div>
  );
}
