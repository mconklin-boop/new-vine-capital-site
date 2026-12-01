import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import BorrowerLayout from "../../../components/BorrowerLayout";
import { requirePortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { BORROWER_BUCKET, feePaymentLinks, loadDealForUser } from "../../../lib/borrowerPortal";
import { setFeePaid } from "../../../lib/feeRequests";
import { syncInvoicePayments } from "../../../lib/truePointInvoices";
import { BORROWER_STAGES, borrowerStage, checklistFor, OTHER_DOC } from "../../../lib/borrowerDocs";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { allowBorrower: true, loginPath: "/borrower/login" });
  if (!result.props?.user) return result;
  const user = result.props.user;
  const supabase = getSupabaseAdmin();
  let deal = await loadDealForUser(supabase, String(context.params.id), user);
  if (!deal) return { notFound: true };
  if ((deal.fee_items || []).some((i) => i.invoiceId && !i.paid)) deal = await syncInvoicePayments(supabase, deal, setFeePaid);
  const [{ data: docs }, { data: messages }] = await Promise.all([
    supabase.from("borrower_documents").select("id, created_at, requirement_key, label, file_name, file_size, status, review_note").eq("deal_id", deal.id).order("created_at", { ascending: false }),
    supabase.from("borrower_messages").select("id, created_at, sender, sender_name, body").eq("deal_id", deal.id).order("created_at", { ascending: true }),
  ]);
  // Only what the borrower should see: no screen results, scores or internal notes.
  const view = {
    id: deal.id,
    title: deal.screen_result?.productLabel || deal.product,
    product: deal.product,
    where: [deal.property_address, deal.property_city, deal.property_state].filter(Boolean).join(", "),
    loan: deal.loan_amount,
    created_at: deal.created_at,
    stage: borrowerStage(deal),
    fee_status: deal.fee_status || "Not Requested",
    fee_items: (deal.fee_items || []).map(({ invoiceId, ...rest }) => rest),
    checklist: checklistFor(deal.product, deal.form_data || {}),
  };
  // Closing with Cornerstone: status, signing and EMD. Escrow instructions only while EMD is due.
  let closing = null;
  if (deal.title_file_id) {
    const [{ data: tf }, { data: ts }] = await Promise.all([
      supabase.from("title_files").select("file_number, status, closing_date, signing_at, signing_location, emd_amount, emd_due_date, emd_received_at, emd_received_amount").eq("id", deal.title_file_id).maybeSingle(),
      supabase.from("title_settings").select("cornerstone_phone, escrow_instructions").eq("id", 1).maybeSingle(),
    ]);
    if (tf) {
      const emdDue = Boolean(tf.emd_amount && !tf.emd_received_at);
      closing = { ...tf, phone: ts?.cornerstone_phone || null, escrow: emdDue ? ts?.escrow_instructions || null : null };
    }
  }
  return { props: { user, deal: view, docs: docs || [], messages: messages || [], payLinks: feePaymentLinks(), bucket: BORROWER_BUCKET, closing } };
}

const stamp = (v) => new Date(v).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" });
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const docTone = { Accepted: "text-[#9be3b4]", "Needs Revision": "text-[#ffb6a9]", Uploaded: "text-white/60" };

function Card({ title, children, right }) {
  return (
    <section className="border border-white/10 bg-[#111613] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xs font-black uppercase tracking-[0.16em] text-[#d5ad62]">{title}</h2>{right}</div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Stages({ stage }) {
  if (stage.index < 0) return <p className="mt-6 border border-white/15 p-4 text-white/70">{stage.note}</p>;
  return (
    <div className="mt-6">
      <ol className="grid grid-cols-5 gap-1 text-center text-[11px] font-black uppercase tracking-wide sm:text-xs">
        {BORROWER_STAGES.map((s, i) => (
          <li key={s} className={`border-t-4 pt-2 ${i <= stage.index ? "border-[#d5ad62] text-[#d5ad62]" : "border-white/15 text-white/40"}`}>{s}</li>
        ))}
      </ol>
      <p className="mt-4 text-white/75">{stage.note}</p>
    </div>
  );
}

function Fees({ deal, payLinks }) {
  if (deal.fee_status === "Not Requested" || !deal.fee_items.length) {
    return <p className="text-sm text-white/60">No fees are due yet. If your deal moves forward, report fees will appear here.</p>;
  }
  return (
    <ul className="grid gap-3">
      {deal.fee_items.map((fee) => {
        const link = payLinks[fee.key];
        return (
          <li key={fee.key} className="flex flex-wrap items-center justify-between gap-3 border border-white/10 p-4">
            <div>
              <p className="font-black">{fee.label} <span className="text-white/60">{fee.amount ? `$${fee.amount}` : ""}</span></p>
              <p className="text-xs text-white/50">{fee.atClosing ? "Collected at closing on your settlement statement" : `Paid to ${fee.payee}${fee.dueBeforeClosing ? " · due before closing" : ""}`}</p>
            </div>
            {fee.atClosing ? (
              <span className="text-xs font-black uppercase text-white/50">Due at closing</span>
            ) : fee.paid ? (
              <span className="text-xs font-black uppercase text-[#9be3b4]">✓ Paid</span>
            ) : fee.key === "appraisal" && !fee.invoiceId ? (
              <span className="text-right text-xs font-black uppercase text-[#f0d99a]">Invoice coming from True Point</span>
            ) : fee.key === "valuationReport" || fee.key === "appraisal" ? (
              <span className="text-right text-xs font-black uppercase text-[#f0d99a]">Invoice emailed by True Point{fee.invoiceUrl && <><br /><a href={fee.invoiceUrl} target="_blank" rel="noopener noreferrer" className="normal-case text-white/60 underline">View invoice</a></>}</span>
            ) : link ? (
              <a href={link} target="_blank" rel="noopener noreferrer" className="bg-[#d5ad62] px-4 py-3 text-xs font-black uppercase text-[#11100b]">Pay {fee.label}</a>
            ) : (
              <span className="text-xs font-black uppercase text-[#f0d99a]">{fee.key === "processingFee" ? "Invoice coming from New Vine Capital" : "Payment link coming by email"}</span>
            )}
          </li>
        );
      })}
      {deal.fee_items.some((f) => f.affiliated) && <li className="text-xs text-white/45">True Point Valuations is affiliated with New Vine Capital through common ownership.</li>}
    </ul>
  );
}

function Documents({ deal, initialDocs, bucket }) {
  const [docs, setDocs] = useState(initialDocs);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const inputs = useRef({});
  const supabase = useMemo(() => (typeof window === "undefined" ? null : createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })), []);
  const rows = [...deal.checklist, OTHER_DOC];

  async function upload(req, fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setBusyKey(req.key); setError("");
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is over 25 MB.`);
        const start = await fetch("/api/borrower/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId: deal.id, requirementKey: req.key, fileName: file.name, size: file.size }) });
        const ticket = await start.json();
        if (!start.ok) throw new Error(ticket.error || "Upload could not start.");
        const { error: upErr } = await supabase.storage.from(bucket).uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type || "application/octet-stream" });
        if (upErr) throw new Error(`Upload failed for ${file.name}.`);
        const done = await fetch("/api/borrower/documents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId: deal.id, requirementKey: req.key, label: req.label, path: ticket.path, fileName: file.name, size: file.size }) });
        const saved = await done.json();
        if (!done.ok) throw new Error(saved.error || "Upload could not be saved.");
        setDocs((list) => [saved.document, ...list]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey("");
      if (inputs.current[req.key]) inputs.current[req.key].value = "";
    }
  }

  const done = deal.checklist.filter((r) => docs.some((d) => d.requirement_key === r.key && d.status !== "Needs Revision")).length;
  return (
    <Card title="Documents" right={<span className="text-xs font-black uppercase text-white/50">{done} of {deal.checklist.length} provided</span>}>
      {error && <p className="mb-3 border border-[#8a2516]/60 bg-[#8a2516]/15 p-3 text-sm text-[#ffb6a9]">{error}</p>}
      <ul className="grid gap-3">
        {rows.map((req) => {
          const files = docs.filter((d) => d.requirement_key === req.key);
          const ok = files.some((d) => d.status !== "Needs Revision");
          return (
            <li key={req.key} className="border border-white/10 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black">{req.key !== "other" && <span className={ok ? "text-[#9be3b4]" : "text-white/30"}>{ok ? "✓ " : "○ "}</span>}{req.label}</p>
                  {req.hint && <p className="text-xs text-white/50">{req.hint}</p>}
                </div>
                <label className={`cursor-pointer border px-4 py-2 text-xs font-black uppercase ${busyKey === req.key ? "border-white/10 text-white/40" : "border-[#d5ad62]/60 text-[#d5ad62] hover:bg-[#d5ad62]/10"}`}>
                  {busyKey === req.key ? "Uploading..." : files.length ? "Upload more" : "Upload"}
                  <input ref={(el) => { inputs.current[req.key] = el; }} type="file" multiple className="hidden" disabled={!!busyKey} accept=".pdf,.jpg,.jpeg,.png,.heic,.doc,.docx,.xls,.xlsx,.csv" onChange={(e) => upload(req, e.target.files)} />
                </label>
              </div>
              {files.length > 0 && (
                <ul className="mt-3 grid gap-1 text-sm">
                  {files.map((f) => (
                    <li key={f.id} className="flex flex-wrap justify-between gap-2 text-white/70">
                      <a href={`/api/borrower/documents/${f.id}`} target="_blank" rel="noopener noreferrer" className="hover:text-[#d5ad62]">{f.file_name} <span className="text-white/40">({kb(f.file_size || 0)})</span></a>
                      <span className={`text-xs font-black uppercase ${docTone[f.status] || ""}`}>{f.status}{f.review_note ? `: ${f.review_note}` : ""}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-white/45">PDF, image, Word or Excel files up to 25 MB. Files are stored privately and only New Vine Capital can see them.</p>
    </Card>
  );
}

function Messages({ dealId, initial }) {
  const [messages, setMessages] = useState(initial);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/borrower/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId, body }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Message not sent");
      setMessages((m) => [...m, data.message]); setBody("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Messages">
      <div className="grid max-h-[420px] gap-3 overflow-y-auto">
        {messages.length === 0 && <p className="text-sm text-white/55">Questions about your deal? Send us a message and we will reply here and by email.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] p-3 text-sm ${m.sender === "borrower" ? "ml-auto bg-[#d5ad62]/15" : "bg-white/5"}`}>
            <p className="whitespace-pre-wrap">{m.body}</p>
            <p className="mt-1 text-[11px] text-white/40">{m.sender === "borrower" ? "You" : m.sender_name || "New Vine Capital"} · {stamp(m.created_at)}</p>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="mt-4 grid gap-2">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="Write a message" className="border border-white/15 bg-[#050605] px-3 py-3 text-sm text-white focus:border-[#d5ad62] focus:outline-none" />
        {error && <p className="text-sm text-[#ffb6a9]">{error}</p>}
        <button disabled={busy || !body.trim()} className="justify-self-end bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b] disabled:opacity-40">{busy ? "Sending" : "Send"}</button>
      </form>
    </Card>
  );
}

function Closing({ c }) {
  const day = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }) : "To be scheduled");
  return (
    <Card title="Closing: Cornerstone Settlement Group">
      <div className="grid gap-2 text-sm">
        <p>File <strong>{c.file_number}</strong> · {c.status}</p>
        <p>Target closing: <strong>{day(c.closing_date)}</strong></p>
        {c.signing_at && <p>Signing: <strong>{stamp(c.signing_at)}</strong>{c.signing_location ? ` at ${c.signing_location}` : ""}</p>}
        {c.emd_amount ? <p>Earnest money: <strong>${Number(c.emd_amount).toLocaleString("en-US")}</strong> {c.emd_received_at ? <span className="text-[#9be3b4]">received</span> : <span className="text-[#f0d99a]">due{c.emd_due_date ? ` by ${day(c.emd_due_date)}` : ""}</span>}</p> : null}
        {c.escrow && (
          <div className="mt-2 border border-[#d5ad62]/50 bg-[#d5ad62]/10 p-4">
            <p className="text-xs font-black uppercase text-[#d5ad62]">Earnest money wire / ACH instructions</p>
            <p className="mt-2 whitespace-pre-wrap font-mono text-xs text-white/85">{c.escrow}</p>
            <p className="mt-3 text-xs font-bold text-[#ffb6a9]">Before sending money, call Cornerstone{c.phone ? ` at ${c.phone}` : ""} to verify these instructions. Cornerstone never sends or changes wire instructions by email.</p>
          </div>
        )}
        <p className="mt-2 text-xs text-white/50">Cornerstone Settlement Group coordinates your title, earnest money, signing and closing{c.phone ? `. Questions: ${c.phone}` : ""}.</p>
      </div>
    </Card>
  );
}

export default function BorrowerDeal({ user, deal, docs, messages, payLinks, bucket, closing }) {
  return (
    <BorrowerLayout user={user}>
      <Link href="/borrower" className="text-xs font-black uppercase tracking-wide text-[#d5ad62] hover:underline">← My deals</Link>
      <h1 className="mt-3 font-serif text-4xl md:text-5xl">{deal.title}</h1>
      <p className="mt-2 text-white/60">{[deal.where, deal.loan ? `$${Number(deal.loan).toLocaleString("en-US")} requested` : null, `submitted ${new Date(deal.created_at).toLocaleDateString("en-US", { timeZone: "America/Denver" })}`].filter(Boolean).join(" · ")}</p>
      <Stages stage={deal.stage} />
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="grid content-start gap-6">
          {closing && <Closing c={closing} />}
          <Card title="Fees"><Fees deal={deal} payLinks={payLinks} /></Card>
          <Documents deal={deal} initialDocs={docs} bucket={bucket} />
        </div>
        <Messages dealId={deal.id} initial={messages} />
      </div>
    </BorrowerLayout>
  );
}
