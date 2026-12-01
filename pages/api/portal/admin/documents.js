import crypto from "crypto";
import { getPortalSession, logPortalEvent } from "../../../../lib/portalAuth";
import { getSupabaseAdmin } from "../../../../lib/supabaseAdmin";
import { alertDocument } from "../../../../lib/investorAlerts";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "25mb",
    },
  },
};

const allowedCategories = ["Company Overview", "Fund Materials", "Risk Disclosures", "Subscription Documents", "Contracts", "Tax Documents", "Monthly Reports", "Investor Notices", "Other"];

async function requireAdmin(req, res) {
  const user = await getPortalSession(req);
  if (!user || user.role !== "Admin") {
    res.status(403).json({ error: "Admin access required" });
    return null;
  }
  return user;
}

function cleanFileName(value) {
  return String(value || "document.pdf").replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120);
}

export default async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const supabase = getSupabaseAdmin();

  if (req.method === "GET") {
    const { data, error } = await supabase.from("portal_documents").select("*").order("upload_date", { ascending: false });
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ documents: data || [] });
  }

  if (req.method === "POST") {
    const { name, category, storage_path, profile_id, role, fileName, contentType, fileBase64 } = req.body || {};
    if (!name || !category) return res.status(400).json({ error: "Document name and category are required" });
    if (!allowedCategories.includes(category)) return res.status(400).json({ error: `Invalid document category: ${category}` });

    let finalStoragePath = storage_path;

    if (fileBase64) {
      const safeName = cleanFileName(fileName);
      finalStoragePath = `documents/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safeName}`;
      const buffer = Buffer.from(String(fileBase64).split(",").pop(), "base64");
      const { error: uploadError } = await supabase.storage
        .from("portal-documents")
        .upload(finalStoragePath, buffer, {
          contentType: contentType || "application/octet-stream",
          upsert: false,
        });
      if (uploadError) return res.status(500).json({ error: uploadError.message });
    }

    if (!finalStoragePath) return res.status(400).json({ error: "Upload a file or provide a storage path" });

    const { data: document, error } = await supabase
      .from("portal_documents")
      .insert({ name, category, storage_path: finalStoragePath, uploaded_by: admin.id })
      .select("*")
      .single();
    if (error) {
      if (error.message?.includes("portal_documents_category_check")) {
        return res.status(500).json({ error: "Supabase document categories are out of date. Run the portal_documents_category_check SQL update from supabase/schema.sql, then retry the upload." });
      }
      return res.status(500).json({ error: error.message });
    }

    if (profile_id || role) {
      const { error: assignmentError } = await supabase.from("portal_document_assignments").insert({ document_id: document.id, profile_id: profile_id || null, role: role || null });
      if (assignmentError) return res.status(500).json({ error: assignmentError.message });
    }

    const alerts = (profile_id || role) && req.body?.notify_investors !== false ? await alertDocument(supabase, { name, profileId: profile_id, role }).catch((e) => ({ error: e.message })) : null;
    await logPortalEvent({ type: "admin_document_create", userId: admin.id, email: admin.email, resourceType: "portal_document", resourceId: document.id, metadata: { name, category, assignedTo: profile_id || role || "unassigned" } });
    return res.status(201).json({ document, alerts });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
