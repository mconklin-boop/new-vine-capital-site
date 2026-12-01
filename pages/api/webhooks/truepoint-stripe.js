import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { setFeePaid } from "../../../lib/feeRequests";
import { verifyWebhook } from "../../../lib/truePointInvoices";

// Stripe webhook from True Point's account: marks the valuation fee paid the moment the
// borrower pays the invoice. Subscribe to the invoice.paid event.
export const config = { api: { bodyParser: false } };

async function readRaw(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const raw = await readRaw(req);
  if (!verifyWebhook(raw, req.headers["stripe-signature"], process.env.TRUEPOINT_STRIPE_WEBHOOK_SECRET)) {
    return res.status(400).json({ error: "Invalid signature" });
  }
  const event = JSON.parse(raw);
  if (event.type !== "invoice.paid") return res.status(200).json({ received: true, ignored: event.type });

  const invoice = event.data?.object || {};
  const dealId = invoice.metadata?.nvc_deal_id;
  const key = invoice.metadata?.fee_key || "valuationReport";
  if (!dealId) return res.status(200).json({ received: true, ignored: "no deal" });

  const supabase = getSupabaseAdmin();
  const { data: deal } = await supabase.from("deal_submissions").select("*").eq("id", dealId).maybeSingle();
  const item = (deal?.fee_items || []).find((i) => i.key === key && i.invoiceId === invoice.id);
  if (!deal || !item) return res.status(200).json({ received: true, ignored: "no matching fee" });
  if (!item.paid) await setFeePaid(supabase, deal, { key, paid: true, by: "stripe (True Point invoice)" });
  return res.status(200).json({ received: true });
}
