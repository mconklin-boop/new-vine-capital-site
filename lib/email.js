// Outbound email via Resend. Server-side only.

export function fromAddress() {
  return process.env.DEAL_FROM_EMAIL || process.env.SCHEDULER_FROM_EMAIL || process.env.EMAIL_FROM || "New Vine Capital <onboarding@resend.dev>";
}

export function dealsInbox() {
  return process.env.DEAL_NOTIFICATION_EMAIL || "deals@newvinecapital.com";
}

export function siteOrigin(req) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (configured) return (configured.startsWith("http") ? configured : `https://${configured}`).replace(/\/$/, "");
  const host = req?.headers?.["x-forwarded-host"] || req?.headers?.host;
  return host ? `https://${host}` : "https://newvinecapital.com";
}

export async function sendEmail({ to, subject, text, html, replyTo, from, cc }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: from || fromAddress(), to: Array.isArray(to) ? to : [to], subject, text, ...(html ? { html } : {}), ...(replyTo ? { reply_to: replyTo } : {}), ...(cc?.length ? { cc } : {}) }),
  });
  if (!response.ok) throw new Error(`Resend email failed: ${await response.text()}`);
  return response.json();
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
