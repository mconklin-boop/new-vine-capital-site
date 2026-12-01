import Link from "next/link";
import { useState } from "react";
import PortalLayout from "../../../components/PortalLayout";
import FeePanel from "../../../components/admin/FeePanel";
import PartnerPanel from "../../../components/admin/PartnerPanel";
import InvestorRoomPanel from "../../../components/admin/InvestorRoomPanel";
import TitleLinkPanel from "../../../components/admin/TitleLinkPanel";
import { requirePortalSession } from "../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { borrowerStage, checklistFor, OTHER_DOC } from "../../../lib/borrowerDocs";
import { setFeePaid } from "../../../lib/feeRequests";
import { syncInvoicePayments } from "../../../lib/truePointInvoices";

export async function getServerSideProps(context) {
  const result = await requirePortalSession(context, { roles: ["Admin"] });
  if (!result.props?.user) return result;
  const supabase = getSupabaseAdmin();
  let { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", String(context.params.id)).maybeSingle();
  if (!deal) return { notFound: true };
  if ((deal.fee_items || []).some((i) => i.invoiceId && !i.paid)) deal = await syncInvoicePayments(supabase, deal, setFeePaid);
  const [{ data: docs }, { data: messages }, portal] = await Promise.all([
    supabase.from("borrower_documents").select("*").eq("deal_id", deal.id).order("created_at", { ascending: false }),
    supabase.from("borrower_messages").select("*").eq("deal_id", deal.id).order("created_at", { ascending: true }),
    deal.borrower_user_id ? supabase.auth.admin.getUserById(deal.borrower_user_id) : Promise.resolve({ data: null }),
  ]);
  const lastSignIn = portal?.data?.user?.last_sign_in_at || null;
  return { props: { user: result.props.user, initialDeal: deal, initialDocs: docs || [], initialMessages: messages || [], lastSignIn } };
}

const stamp = (v) => (v ? new Date(v).toLocaleString("en-US", { timeZone: "America/Denver", dateStyle: "medium", timeStyle: "short" }) : "");
const tone = { Accepted: "text-[#9be3b4]", "Needs Revision": "text-[#ffb6a9]", Uploaded: "text-[#f0d99a]" };

function Section({ title, right, children }) {
  return (
    <section className="border border-white/10 bg-[#111613] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs font-black uppercase tracking-[0.16em] text-[#d5ad62]">{title}</p>{right}</div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DocRow({ doc, onSaved }) {
  const [note, setNote] = useState(doc.review_note || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function review(status) {
    setBusy(true); setMsg("");
    const response = await fetch("/api/portal/admin/borrower-documents", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: doc.id, status, note }) });
    const data = await response.json();
    setBusy(false);
    if (!response.ok) return setMsg(data.error || "Failed");
    onSaved(data.document); setMsg(data.message);
  }
  return (
    <li className="border border-white/10 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a href={`/api/borrower/documents/${doc.id}`} target="_blank" rel="noopener noreferrer" className="font-black hover:text-[#d5ad62]">{doc.file_name}</a>
        <span className={`text-xs font-black uppercase ${tone[doc.status] || ""}`}>{doc.status}</span>
      </div>
      <p className="text-xs text-white/45">{stamp(doc.created_at)}{doc.reviewed_by ? ` · reviewed by ${doc.reviewed_by}` : ""}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to borrower (for revisions)" className="min-w-[200px] flex-1 border border-white/15 bg-[#050605] px-3 py-2 text-xs text-white" />
        <button disabled={busy} onClick={() => review("Accepted")} className="border border-[#3f8f5f] px-3 py-2 text-xs font-black uppercase text-[#9be3b4] disabled:opacity-50">Accept</button>
        <button disabled={busy} onClick={() => review("Needs Revision")} className="border border-[#8a2516] px-3 py-2 text-xs font-black uppercase text-[#ffb6a9] disabled:opacity-50">Needs Revision</button>
      </div>
      {msg && <p className="mt-1 text-xs text-white/55">{msg}</p>}
    </li>
  );
}

export default function AdminDealFile({ user, initialDeal, initialDocs, initialMessages, lastSignIn }) {
  const [deal, setDeal] = useState(initialDeal);
  const [docs, setDocs] = useState(initialDocs);
  const [messages, setMessages] = useState(initialMessages);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");

  const checklist = [...checklistFor(deal.product, deal.form_data || {}), OTHER_DOC];
  const stage = borrowerStage(deal);

  async function post(url, body, label) {
    setBusy(label); setNote("");
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed");
      return data;
    } catch (err) {
      setNote(err.message);
      return null;
    } finally {
      setBusy("");
    }
  }

  async function sendReply(e) {
    e.preventDefault();
    const data = await post("/api/portal/admin/borrower-messages", { dealId: deal.id, body: reply }, "reply");
    if (data) { setMessages((m) => [...m, data.message]); setReply(""); setNote(data.note); }
  }

  async function invite() {
    const data = await post("/api/portal/admin/borrower-invite", { dealId: deal.id }, "invite");
    if (data) { if (data.submission) setDeal(data.submission); setNote(data.message); }
  }

  const where = [deal.property_address, deal.property_city, deal.property_state].filter(Boolean).join(", ");
  return (
    <PortalLayout user={user} title={`${deal.contact_name}: ${deal.screen_result?.productLabel || deal.product}`}>
      <div className="flex flex-wrap gap-4 text-xs font-black uppercase tracking-wide">
        <Link href={`/investor-portal/admin-deal-submissions#${deal.id}`} className="text-[#d5ad62] hover:underline">← Deal Pipeline</Link>
        {deal.contact_id && <Link href={`/investor-portal/admin-contacts/${deal.contact_id}`} className="text-[#d5ad62] hover:underline">Contact</Link>}
      </div>
      <p className="mt-3 text-sm text-white/60">{[where, deal.loan_amount ? `$${Number(deal.loan_amount).toLocaleString("en-US")}` : null, `Status: ${deal.status}`, `${deal.screen_decision} (${deal.screen_score}/100)`, `Borrower sees: ${stage.label}`].filter(Boolean).join(" · ")}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="grid content-start gap-6">
          <Section title="Borrower portal" right={<button onClick={invite} disabled={!!busy} className="border border-white/20 px-3 py-2 text-xs font-black uppercase text-white/70 hover:border-[#d5ad62] disabled:opacity-50">{busy === "invite" ? "Sending" : deal.borrower_user_id ? "Resend portal email" : "Create portal + invite"}</button>}>
            <p className="text-sm text-white/70">
              {deal.borrower_user_id ? <>Portal created{deal.portal_invited_at ? ` · invite sent ${stamp(deal.portal_invited_at)}` : ""} · {lastSignIn ? `last login ${stamp(lastSignIn)}` : "borrower has not logged in yet"}</> : "No portal account yet."}
            </p>
            {note && <p className="mt-2 text-xs text-white/55">{note}</p>}
          </Section>

          <FeePanel item={deal} onSaved={setDeal} />

          <Section title="Title (Cornerstone Settlement Group)"><TitleLinkPanel deal={deal} /></Section>

          <Section title="Lending partners"><PartnerPanel dealId={deal.id} /></Section>

          <Section title="Investor deal room"><InvestorRoomPanel dealId={deal.id} status={deal.status} /></Section>

          <Section title="Documents" right={<span className="text-xs font-black uppercase text-white/50">{checklist.filter((r) => r.key !== "other" && docs.some((d) => d.requirement_key === r.key && d.status !== "Needs Revision")).length} of {checklist.length - 1} provided</span>}>
            <ul className="grid gap-4">
              {checklist.map((req) => {
                const files = docs.filter((d) => d.requirement_key === req.key);
                if (req.key === "other" && !files.length) return null;
                return (
                  <li key={req.key}>
                    <p className="text-sm font-black">{files.some((f) => f.status !== "Needs Revision") ? "✓ " : "○ "}{req.label}</p>
                    {files.length === 0 ? <p className="text-xs text-white/40">Not uploaded</p> : (
                      <ul className="mt-2 grid gap-2">{files.map((d) => <DocRow key={d.id} doc={d} onSaved={(u) => setDocs((list) => list.map((x) => (x.id === u.id ? u : x)))} />)}</ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>

        <Section title="Messages with borrower">
          <div className="grid max-h-[520px] gap-3 overflow-y-auto">
            {messages.length === 0 && <p className="text-sm text-white/50">No messages yet.</p>}
            {messages.map((m) => (
              <div key={m.id} className={`max-w-[85%] p-3 text-sm ${m.sender === "nvc" ? "ml-auto bg-[#d5ad62]/15" : "bg-white/5"}`}>
                <p className="whitespace-pre-wrap">{m.body}</p>
                <p className="mt-1 text-[11px] text-white/40">{m.sender === "nvc" ? "NVC" : m.sender_name || deal.contact_name} · {stamp(m.created_at)}</p>
              </div>
            ))}
          </div>
          <form onSubmit={sendReply} className="mt-4 grid gap-2">
            <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} placeholder="Reply (borrower gets an email notice)" className="border border-white/15 bg-[#050605] px-3 py-3 text-sm text-white" />
            <button disabled={!!busy || !reply.trim()} className="justify-self-end bg-[#d5ad62] px-5 py-3 text-xs font-black uppercase text-[#11100b] disabled:opacity-40">{busy === "reply" ? "Sending" : "Send"}</button>
          </form>
        </Section>
      </div>
    </PortalLayout>
  );
}
