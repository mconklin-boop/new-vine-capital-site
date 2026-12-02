/**
 * Social Leads Log -> New Vine Capital portal sync.
 *
 * Runs hourly; only acts 7 AM-7 PM Mountain. Sends rows where Brand = "New Vine Capital" and
 * Portal Status = "Not Added" to the portal, then writes back ONLY column M ("Added") and
 * column N (portal ID). Never edits any other column.
 *
 * Setup (once):
 *   1. Extensions > Apps Script in the Social Leads Log sheet; paste this file.
 *   2. Project Settings > Script Properties > add LEADS_SYNC_SECRET (copy the value from Vercel:
 *      new-vine-capital-site > Settings > Environment Variables > LEADS_SYNC_SECRET).
 *   3. Run installHourlyTrigger once and approve the permissions.
 * If a run fails, Google emails the script owner (trigger failure notification).
 */
const SPREADSHEET_ID = '1dUUbU1iKXZJ4MXoVvHHqkRj9sSkdiGH7i55_eRPNtPs';
const TAB = 'Leads';
const PORTAL_URL = 'https://www.newvinecapital.com/api/leads/import';
const BRAND = 'New Vine Capital';
const COL = { BRAND: 2, LINK: 5, PORTAL_STATUS: 13, PORTAL_ID: 14 }; // 1-based: B, E, M, N
const EXPECTED_HEADERS = { 2: 'Brand', 5: 'Post / Profile Link', 13: 'Portal Status', 14: 'Portal ID' };

function syncNewVineLeads() {
  const hour = Number(Utilities.formatDate(new Date(), 'America/Denver', 'H'));
  if (hour < 7 || hour > 19) return; // 7 AM through the 7 PM run, Mountain time
  runSync_();
}

// Same as the hourly job but ignores the time window (for a manual run).
function syncNowIgnoringHours() {
  runSync_();
}

function runSync_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('LEADS_SYNC_SECRET');
    if (!secret) throw new Error('LEADS_SYNC_SECRET is not set in Script Properties.');
    const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(TAB);
    if (!sheet) throw new Error('Tab "' + TAB + '" not found.');
    const values = sheet.getDataRange().getDisplayValues();
    const header = values[0] || [];
    Object.keys(EXPECTED_HEADERS).forEach(function (c) {
      if (String(header[c - 1]).trim() !== EXPECTED_HEADERS[c]) throw new Error('Column ' + c + ' header should be "' + EXPECTED_HEADERS[c] + '" but is "' + header[c - 1] + '". Sync stopped so no wrong column gets written.');
    });

    const rows = [];
    for (let i = 1; i < values.length; i++) {
      const v = values[i];
      if (String(v[COL.BRAND - 1]).trim() !== BRAND) continue;
      if (String(v[COL.PORTAL_STATUS - 1]).trim().toLowerCase() !== 'not added') continue;
      if (!String(v[COL.LINK - 1]).trim()) continue;
      rows.push({ sheetRow: i + 1, values: v.slice(0, 16) });
    }
    if (!rows.length) return;

    const response = UrlFetchApp.fetch(PORTAL_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-sync-secret': secret },
      payload: JSON.stringify({ rows: rows }),
      muteHttpExceptions: true,
    });
    const code = response.getResponseCode();
    if (code !== 200) throw new Error('Portal returned ' + code + ': ' + response.getContentText().slice(0, 300));
    const body = JSON.parse(response.getContentText());

    const errors = [];
    body.results.forEach(function (r) {
      if ((r.result === 'added' || r.result === 'duplicate') && r.id && r.sheetRow) {
        // Only write if the row still holds the same lead (rows can move while the sync runs).
        const sent = rows.filter(function (x) { return x.sheetRow === r.sheetRow; })[0];
        const linkNow = sheet.getRange(r.sheetRow, COL.LINK).getDisplayValue();
        if (!sent || linkNow !== sent.values[COL.LINK - 1]) { errors.push('Row ' + r.sheetRow + ' moved; not written'); return; }
        sheet.getRange(r.sheetRow, COL.PORTAL_STATUS, 1, 2).setValues([['Added', r.id]]); // M and N only
      } else if (r.result === 'error') {
        errors.push('Row ' + r.sheetRow + ' (' + r.name + '): ' + r.error);
      }
    });
    console.log('Leads sync: ' + JSON.stringify(body.summary));
    if (errors.length) throw new Error('Leads sync finished with errors: ' + errors.join('; '));
  } finally {
    lock.releaseLock();
  }
}

function installHourlyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncNewVineLeads') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncNewVineLeads').timeBased().everyHours(1).create();
}
