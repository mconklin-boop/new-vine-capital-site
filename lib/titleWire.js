// Secure wire-instruction access for title parties (server-side only).
// Link by email + 6-digit code by phone; both are stored only as SHA-256 hashes.
import crypto from "crypto";
import { fullAddress } from "./titleShared";
import { cornerstoneAddress, loadSettings, logTitle, notifyCornerstone, sendCornerstoneEmail } from "./titleFiles";
import { siteOrigin } from "./email";

export const WIRE_LINK_HOURS = 72;
export const WIRE_MAX_FAILED = 5;
export const WIRE_MAX_VIEWS = 5;

const sha = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");

export async function createWireLink(supabase, file, party, { by }) {
  if (!party?.email) throw new Error("This party has no email address.");
  const settings = await loadSettings(supabase);
  if (!settings.escrow_instructions) throw new Error("Add the escrow instructions in Title Settings first.");
  const token = crypto.randomBytes(24).toString("base64url");
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const expires = new Date(Date.now() + WIRE_LINK_HOURS * 3600 * 1000);
  // A new link replaces any earlier one for the same person on this file.
  await supabase.from("title_wire_access").update({ revoked_at: new Date().toISOString() }).eq("file_id", file.id).eq("email", party.email).is("revoked_at", null);
  const { error } = await supabase.from("title_wire_access").insert({ file_id: file.id, party_id: party.id, email: party.email, name: party.name, token_hash: sha(token), code_hash: sha(code), expires_at: expires.toISOString(), created_by: by });
  if (error) throw new Error(/title_wire_access/.test(error.message) ? "Run supabase/title_wire_access.sql in Supabase first." : error.message);
  const link = `${siteOrigin()}/wire/${token}`;
  const first = String(party.name || "").split(" ")[0] || "there";
  await sendCornerstoneEmail({
    to: party.email,
    subject: `Secure link: wire instructions for ${fullAddress(file)} (File ${file.file_number})`,
    text: [
      `Hi ${first},`,
      "",
      `Cornerstone Settlement Group has prepared wire instructions for ${fullAddress(file)}. For your protection, they are not included in this email.`,
      "",
      `Open this secure link: ${link}`,
      "",
      `You will need a 6-digit code that Cornerstone will give you by phone. If you have not received a call, call us${settings.cornerstone_phone ? ` at ${settings.cornerstone_phone}` : ""}. The link expires in ${WIRE_LINK_HOURS} hours.`,
      "",
      "Cornerstone will never send or change wire instructions by email. If anyone emails you different instructions, do not send money; call us.",
      "",
      "Cornerstone Settlement Group",
      [settings.cornerstone_phone, cornerstoneAddress()].filter(Boolean).join(" · "),
    ].join("\n"),
  });
  await logTitle(supabase, file.id, { type: "emd", summary: `Secure wire link emailed to ${party.name} <${party.email}>; code given to admin to read by phone (expires ${expires.toLocaleString("en-US", { timeZone: "America/Denver" })})`, by });
  return { code, expiresAt: expires.toISOString() };
}

// Returns { ok, error, data } for the public page.
export async function openWireLink(supabase, token, code) {
  const { data: access } = await supabase.from("title_wire_access").select("*").eq("token_hash", sha(token)).maybeSingle();
  if (!access) return { ok: false, error: "This link is not valid." };
  if (access.revoked_at) return { ok: false, error: "This link has been replaced or cancelled. Call Cornerstone for a new one." };
  if (new Date(access.expires_at) < new Date()) return { ok: false, error: "This link has expired. Call Cornerstone for a new one." };
  const failedSoFar = Number(access.failed_attempts || 0);
  const viewsSoFar = Number(access.views || 0);
  if (failedSoFar >= WIRE_MAX_FAILED) return { ok: false, error: "Too many incorrect codes. This link is locked; call Cornerstone." };
  if (viewsSoFar >= WIRE_MAX_VIEWS) return { ok: false, error: "This link has been used the maximum number of times. Call Cornerstone for a new one." };
  if (code === undefined) return { ok: true, needsCode: true };

  const { data: file } = await supabase.from("title_files").select("*").eq("id", access.file_id).maybeSingle();
  if (!/^\d{6}$/.test(String(code)) || sha(code) !== access.code_hash) {
    const failed = failedSoFar + 1;
    await supabase.from("title_wire_access").update({ failed_attempts: failed }).eq("id", access.id);
    if (file && failed >= WIRE_MAX_FAILED) {
      await logTitle(supabase, file.id, { type: "emd", summary: `Secure wire link LOCKED after ${failed} wrong codes (${access.email})`, by: "system" });
      await notifyCornerstone(`[Wire link locked] ${file.file_number}`, [`The secure wire link for ${access.name} <${access.email}> on ${fullAddress(file)} was locked after ${failed} incorrect codes.`, "If this was not the buyer, treat it as a possible fraud attempt."]);
    }
    return { ok: false, error: failed >= WIRE_MAX_FAILED ? "Too many incorrect codes. This link is locked; call Cornerstone." : `That code is not correct. ${WIRE_MAX_FAILED - failed} attempt(s) left.` };
  }

  const settings = await loadSettings(supabase);
  await supabase.from("title_wire_access").update({ views: viewsSoFar + 1, last_viewed_at: new Date().toISOString() }).eq("id", access.id);
  if (file) await logTitle(supabase, file.id, { type: "emd", summary: `Wire instructions viewed by ${access.name} <${access.email}>`, by: access.email });
  return {
    ok: true,
    data: {
      fileNumber: file?.file_number,
      property: file ? fullAddress(file) : "",
      emdAmount: file?.emd_amount || null,
      phone: settings.cornerstone_phone || null,
      instructions: settings.escrow_instructions || "",
      reference: file?.file_number,
    },
  };
}
