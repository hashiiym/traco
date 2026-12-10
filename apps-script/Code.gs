/**
 * TRACO Google Apps Script Write Gateway
 * Deploy as Web App (Execute as: Me, Who has access: Anyone).
 * Script Properties required:
 *   - TRACO_SHEET_ID: Spreadsheet ID for TRACO_DATABASE
 *   - TRACO_SIGNING_SECRET: Shared HMAC-SHA256 secret matching APPS_SCRIPT_SIGNING_SECRET
 */

var MAX_SKEW_SECONDS = 300; // 5 minutes replay protection window

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var envelope = JSON.parse(e.postData.contents);
    var timestamp = String(envelope.timestamp || "");
    var nonce = String(envelope.nonce || "");
    var signature = String(envelope.signature || "");
    var rawPayload = String(envelope.payload || "");

    if (!timestamp || !nonce || !signature || !rawPayload) {
      return jsonResponse({ ok: false, status: "rejected", message: "Missing signature headers" });
    }

    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty("TRACO_SIGNING_SECRET");
    var sheetId = props.getProperty("TRACO_SHEET_ID");
    if (!secret || !sheetId) {
      return jsonResponse({ ok: false, status: "rejected", message: "Gateway properties not configured" });
    }

    // 1. Verify timestamp freshness
    var nowSec = Math.floor(Date.now() / 1000);
    var reqSec = parseInt(timestamp, 10);
    if (isNaN(reqSec) || Math.abs(nowSec - reqSec) > MAX_SKEW_SECONDS) {
      return jsonResponse({ ok: false, status: "rejected", message: "Expired request timestamp" });
    }

    // 2. Verify HMAC-SHA256 signature
    var expectedSig = computeHmacHex(secret, timestamp + "." + nonce + "." + rawPayload);
    if (!constantTimeEqual(expectedSig, signature)) {
      return jsonResponse({ ok: false, status: "rejected", message: "Invalid request signature" });
    }

    // 3. Acquire global script lock to serialize all financial mutations
    lock.waitLock(25000);

    // 4. Reject replayed nonces
    var cache = CacheService.getScriptCache();
    var nonceKey = "nonce_" + nonce;
    if (cache.get(nonceKey)) {
      return jsonResponse({ ok: false, status: "rejected", message: "Replayed request nonce" });
    }
    cache.put(nonceKey, "1", MAX_SKEW_SECONDS + 60);

    var mutation = JSON.parse(rawPayload);
    var opId = String(mutation.operation_id || "");
    if (!opId) {
      return jsonResponse({ ok: false, status: "rejected", message: "Missing operation_id" });
    }

    var ss = SpreadsheetApp.openById(sheetId);

    // 5. Idempotency check against AuditLogs
    var auditSheet = ss.getSheetByName("AuditLogs");
    if (auditSheet && hasOperationId(auditSheet, opId)) {
      return jsonResponse({
        ok: true,
        status: "duplicate_operation",
        operation_id: opId,
        message: "Operation already committed"
      });
    }

    // 6. Apply row updates using RAW value semantics
    var updates = mutation.updates || [];
    for (var u = 0; u < updates.length; u++) {
      applySheetUpdate(ss, updates[u]);
    }

    // 7. Apply row appends using RAW value semantics
    var appends = mutation.appends || [];
    for (var a = 0; a < appends.length; a++) {
      applySheetAppend(ss, appends[a]);
    }

    // 8. Append AuditLog entry
    if (mutation.audit && auditSheet) {
      var nextRow = auditSheet.getLastRow() + 1;
      auditSheet.getRange(nextRow, 1, 1, mutation.audit.length).setValues([mutation.audit]);
    }

    SpreadsheetApp.flush();

    return jsonResponse({
      ok: true,
      status: "committed",
      operation_id: opId
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      status: "rejected",
      message: err && err.message ? err.message : String(err)
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_e) {}
  }
}

function hasOperationId(auditSheet, opId) {
  var lastRow = auditSheet.getLastRow();
  if (lastRow < 2) return false;
  // operation_id is column 3 (C) in AuditLogs
  var values = auditSheet.getRange(2, 3, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === opId) {
      return true;
    }
  }
  return false;
}

function applySheetAppend(ss, appendOp) {
  var sheet = ss.getSheetByName(appendOp.sheet);
  if (!sheet) {
    throw new Error("Missing sheet: " + appendOp.sheet);
  }
  var rows = appendOp.rows || [];
  if (rows.length === 0) return;

  var startRow = sheet.getLastRow() + 1;
  var numCols = rows[0].length;
  var range = sheet.getRange(startRow, 1, rows.length, numCols);
  // Force plain text / raw number formatting to neutralize formula evaluation
  range.setNumberFormat("@");
  range.setValues(rows);
}

function applySheetUpdate(ss, updateOp) {
  var sheet = ss.getSheetByName(updateOp.sheet);
  if (!sheet) {
    throw new Error("Missing sheet: " + updateOp.sheet);
  }
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return;

  var headers = data[0];
  var idColIdx = headers.indexOf(updateOp.idColumn);
  if (idColIdx === -1) {
    throw new Error("Column not found: " + updateOp.idColumn);
  }

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][idColIdx]) === String(updateOp.idValue)) {
      var keys = Object.keys(updateOp.updates);
      for (var k = 0; k < keys.length; k++) {
        var colName = keys[k];
        var colIdx = headers.indexOf(colName);
        if (colIdx === -1) {
          throw new Error("Update column not found: " + colName);
        }
        var cell = sheet.getRange(r + 1, colIdx + 1);
        cell.setValue(updateOp.updates[colName]);
      }
      return;
    }
  }
  throw new Error("Record not found for update: " + updateOp.idValue);
}

function computeHmacHex(secret, message) {
  var sigBytes = Utilities.computeHmacSha256Signature(message, secret);
  var hex = [];
  for (var i = 0; i < sigBytes.length; i++) {
    var b = (sigBytes[i] + 256) % 256;
    hex.push(("0" + b.toString(16)).slice(-2));
  }
  return hex.join("");
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
