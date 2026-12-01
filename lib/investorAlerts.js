// Investor email alerts (server-side only): new opportunity, distribution or note payment
// posted, document added. Each alert also lands in the portal notifications table when it
// exists. Emails link back to the portal and never include figures from other investors.

import { dealsInbox, escapeHtml, sendEmail, siteOrigin } from "./email";

const ACTIVE = (p) => !p.deactivated && p.email;

// Investors who can see a deal: specific profiles plus everyone holding an assigned role.
export async function recipientsForDeal(supabase, dealId) {
  const { data: assignments } = await supabase.from("investor_deal_assignments").select("profile_id, role").eq("deal_id", dealId);
  const ids = (assignments || []).map((a) => a.profile_id).filter(Boolean);
  const roles = (assignments || []).map((a) => a.role).filter(Boolean);
  const found = [];
  if (ids.length) {
    const { data } = await supabase.from("portal_profiles").select("id, email, name, role, status, deactivated").in("id", ids);
    found.push(...(data || []));
  }
  if (roles.length) {
    const { data } = await supabase.from("portal_profiles").select("id, email, name, role, status, deactivated").in("role", roles);
    found.push(...(data || []));
  }
  const unique = new Map();
  for (const p of found) if (ACTIVE(p) && p.role !== "Admin") unique.set(p.id, p);
  return [...unique.values()];
}

export async function profileById(supabase, id) {
  const { data } = await supabase.from("portal_profiles").select("id, email, name, role, status, deactivated").eq("id", id).maybeSingle();
  return data && ACTIVE(data) ? data : null;
}

function layout(first, lines, href, cta) {
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px"><p>Hi ${escapeHtml(first)},</p>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}<p style="margin:22px 0"><a href="${escapeHtml(href)}" style="background:#d5ad62;color:#11100b;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">${escapeHtml(cta)}</a></p><p>New Vine Capital<br>Investor Relations | 720-817-4277</p><p style="font-size:12px;color:#666">Private and confidential. Available only to approved investors. Not an offer to sell or a solicitation of an offer to buy any security; any offering is made only through its offering documents. Target returns are not guaranteed and investments may lose principal.</p></div>`;
  const text = [`Hi ${first},`, "", ...lines, "", `${cta}: ${href}`, "", "New Vine Capital | Investor Relations | 720-817-4277", "", "Private and confidential. Not an offer to sell or a solicitation of an offer to buy any security; any offering is made only through its offering documents."].join("\n");
  return { html, text };
}

async function notify(supabase, people, { subject, lines, path, cta, type, message }) {
  const origin = siteOrigin();
  const sent = [];
  const failed = [];
  for (const person of people) {
    const first = String(person.name || "").split(" ")[0] || "there";
    try {
      await sendEmail({ to: person.email, subject, replyTo: dealsInbox(), ...layout(first, lines, `${origin}${path}`, cta) });
      sent.push(person.email);
    } catch (e) {
      failed.push(person.email);
      console.error("Investor alert failed", person.email, e.message);
    }
    try {
      await supabase.from("investor_portal_notifications").insert({ investor_id: person.id, type, message, display_date: new Date().toISOString().slice(0, 10) });
    } catch {
      // Notifications table is optional.
    }
  }
  return { sent, failed };
}

export async function alertNewOpportunity(supabase, deal, { recipients } = {}) {
  const people = recipients || (await recipientsForDeal(supabase, deal.id));
  return notify(supabase, people, {
    subject: `New investment opportunity: ${deal.name}`,
    lines: [`A new opportunity has been added to your investor portal: ${deal.name}${deal.location ? ` (${deal.location})` : ""}.`, "Log in to review the summary, documents and allocation details."],
    path: `/investor/deals/${encodeURIComponent(deal.id)}`,
    cta: "Review Opportunity",
    type: "opportunity",
    message: `New opportunity: ${deal.name}`,
  });
}

export async function alertDocument(supabase, { name, dealId, dealName, profileId, role }) {
  let people = [];
  if (dealId) people = await recipientsForDeal(supabase, dealId);
  else if (profileId) people = [await profileById(supabase, profileId)].filter(Boolean);
  else if (role) {
    const { data } = await supabase.from("portal_profiles").select("id, email, name, role, status, deactivated").eq("role", role);
    people = (data || []).filter((p) => ACTIVE(p) && p.role !== "Admin");
  }
  return notify(supabase, people, {
    subject: `New document in your investor portal: ${name}`,
    lines: [`A new document has been added to your investor portal${dealName ? ` for ${dealName}` : ""}: ${name}.`],
    path: "/investor/documents",
    cta: "View Documents",
    type: "document",
    message: `New document: ${name}`,
  });
}

// A distribution or note payment for one investor, or every investor in a deal when it is deal-level.
export async function alertPayment(supabase, { investorId, dealId, label, amount, date }) {
  let people = [];
  if (investorId) people = [await profileById(supabase, investorId)].filter(Boolean);
  else if (dealId) people = await recipientsForDeal(supabase, dealId);
  const showAmount = Boolean(investorId) && Number(amount) > 0;
  return notify(supabase, people, {
    subject: `Payment posted: ${label}`,
    lines: [`A payment has been posted to your investor portal for ${label}${showAmount ? `: $${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""}${date ? ` on ${date}` : ""}.`, "See your portal for payment details and history."],
    path: investorId ? "/investor/notes" : "/investor/reporting",
    cta: "View Payment",
    type: "distribution",
    message: `Payment posted: ${label}`,
  });
}
