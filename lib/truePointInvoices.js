// True Point Valuations invoices through True Point's own Stripe account (server-side only).
//
// When NVC requests underwriting fees, the portal creates a $250 Valuation Report invoice (or,
// once an admin enters the marked-up price, a Full Appraisal invoice) in
// True Point's Stripe account for that borrower and deal, and marks the fee paid when Stripe
// reports the invoice paid. True Point stays the merchant of record; NVC never touches the funds.
//
// Env:
//   TRUEPOINT_STRIPE_SECRET_KEY      restricted key from True Point's live Stripe account
//                                    (Customers: write, Invoices: write)
//   TRUEPOINT_STRIPE_WEBHOOK_SECRET  optional, signing secret for the invoice.paid webhook

import crypto from "crypto";

const API_VERSION = "2024-06-20";
const DAYS_UNTIL_DUE = 7;

export function truePointInvoicingEnabled() {
  return Boolean(process.env.TRUEPOINT_STRIPE_SECRET_KEY);
}

async function stripe(path, { method = "GET", params } = {}) {
  const key = process.env.TRUEPOINT_STRIPE_SECRET_KEY;
  if (!key) throw new Error("TRUEPOINT_STRIPE_SECRET_KEY is not set.");
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`;
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Stripe-Version": API_VERSION, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "GET" ? undefined : body,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`True Point Stripe: ${data?.error?.message || response.status}`);
  return data;
}

async function findOrCreateCustomer(deal) {
  const found = await stripe("customers", { params: { email: deal.contact_email, limit: "1" } });
  if (found.data?.[0]) return found.data[0].id;
  const created = await stripe("customers", {
    method: "POST",
    params: { email: deal.contact_email, name: deal.contact_name || deal.contact_email, ...(deal.contact_phone ? { phone: deal.contact_phone } : {}), "metadata[source]": "NVC borrower portal" },
  });
  return created.id;
}

// Creates, finalizes and emails a Valuation Report invoice. Stripe sends the invoice email from
// True Point's account and the borrower pays directly from it. Returns { invoiceId, invoiceUrl }.
export async function createValuationInvoice(deal, amountDollars, { key = "valuationReport", label = "Valuation Report" } = {}) {
  const customer = await findOrCreateCustomer(deal);
  const address = [deal.property_address, deal.property_city, deal.property_state].filter(Boolean).join(", ");
  const invoice = await stripe("invoices", {
    method: "POST",
    params: {
      customer,
      collection_method: "send_invoice",
      days_until_due: String(DAYS_UNTIL_DUE),
      pending_invoice_items_behavior: "exclude",
      description: `${label}${address ? ` for ${address}` : ""}`,
      ...(address ? { "custom_fields[0][name]": "Property", "custom_fields[0][value]": address.slice(0, 140) } : {}),
      "metadata[nvc_deal_id]": deal.id,
      "metadata[fee_key]": key,
    },
  });
  await stripe("invoiceitems", {
    method: "POST",
    params: { customer, invoice: invoice.id, amount: String(Math.round(amountDollars * 100)), currency: "usd", description: label, "metadata[nvc_deal_id]": deal.id },
  });
  const finalized = await stripe(`invoices/${invoice.id}/finalize`, { method: "POST", params: { auto_advance: "false" } });
  await stripe(`invoices/${invoice.id}/send`, { method: "POST" });
  return { invoiceId: finalized.id, invoiceUrl: finalized.hosted_invoice_url };
}

export async function getInvoice(invoiceId) {
  return stripe(`invoices/${encodeURIComponent(invoiceId)}`);
}

// Checks every unpaid fee on the deal that has a True Point invoice and marks paid ones.
// setFeePaid is passed in to avoid a circular import. Returns the (possibly updated) deal.
export async function syncInvoicePayments(supabase, deal, setFeePaid) {
  if (!truePointInvoicingEnabled()) return deal;
  let current = deal;
  for (const item of deal.fee_items || []) {
    if (item.paid || !item.invoiceId) continue;
    try {
      const invoice = await getInvoice(item.invoiceId);
      if (invoice.status === "paid") {
        const { submission } = await setFeePaid(supabase, current, { key: item.key, paid: true, by: "stripe (True Point invoice)" });
        current = submission;
      }
    } catch (error) {
      console.error("True Point invoice sync failed", error);
    }
  }
  return current;
}

// Stripe webhook signature check (Stripe-Signature: t=...,v1=...).
export function verifyWebhook(rawBody, header, secret, toleranceSeconds = 300) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(String(header).split(",").map((p) => p.split("=", 2)).filter((p) => p.length === 2).map(([k, v]) => [k, v]));
  const timestamp = Number(parts.t);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  const signatures = String(header).split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  return signatures.some((sig) => sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}
