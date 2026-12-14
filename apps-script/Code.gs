/**
 * TRACO Google Apps Script Write Gateway
 *
 * Deployment requirements:
 *   1. Services (+): Add "Google Sheets API" (identifier: "Sheets", version: "v4").
 *   2. Project Settings -> Script Properties:
 *      - TRACO_SHEET_ID: Spreadsheet ID for TRACO_DATABASE
 *      - TRACO_SIGNING_SECRET: Shared HMAC-SHA256 secret matching APPS_SCRIPT_SIGNING_SECRET
 *   3. Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 */

var MAX_SKEW_SECONDS = 300; // 5 minutes replay protection window
var GATEWAY_SCHEMA_VERSION = "1.2.0";
var REQUIRED_SHEETS = [
  "Users",
  "Wallets",
  "Transactions",
  "LedgerEntries",
  "Contacts",
  "Debts",
  "Settlements",
  "Categories",
  "Budgets",
  "ImportBatches",
  "MerchantRules",
  "Reconciliations",
  "AuditLogs",
  "Settings"
];
var OPTIONAL_V1_1_SHEETS = [
  "SavingsTargets",
  "SavingsGoals",
  "GoalAllocations"
];
var OPTIONAL_V1_2_SHEETS = [
  "Wishlist"
];

/**
 * Optional helper you can run once inside the Apps Script editor
 * to grant Spreadsheet permissions and confirm Script Properties are set.
 */
function authorizeGatewayInEditor() {
  var props = PropertiesService.getScriptProperties();
  var secret = String(props.getProperty("TRACO_SIGNING_SECRET") || "").trim();
  var sheetId = String(props.getProperty("TRACO_SHEET_ID") || "").trim();
  if (!secret || !sheetId) {
    throw new Error("Set TRACO_SHEET_ID and TRACO_SIGNING_SECRET in Script Properties first.");
  }
  var ss = SpreadsheetApp.openById(sheetId);
  var sheetNames = ss.getSheets().map(function (s) { return s.getName(); });
  Logger.log("Connected to spreadsheet: " + ss.getName() + " (" + sheetNames.length + " sheets)");
}

/**
 * Safe non-mutating reachability probe for GET requests.
 * Exposes no secrets, spreadsheet IDs, or financial data.
 */
function doGet() {
  return jsonResponse({
    ok: true,
    service: "traco-write-gateway",
    status: "online",
    note: "Send HMAC-signed POST requests for ping and atomic mutations."
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, status: "rejected", message: "Missing POST body" });
    }

    var envelope;
    try {
      envelope = JSON.parse(e.postData.contents);
    } catch (_parseErr) {
      return jsonResponse({ ok: false, status: "rejected", message: "Invalid JSON envelope" });
    }

    var timestamp = String(envelope.timestamp || "").trim();
    var nonce = String(envelope.nonce || "").trim();
    var signature = String(envelope.signature || "").trim();
    var rawPayload = String(envelope.payload || "");

    if (!timestamp || !nonce || !signature || !rawPayload) {
      return jsonResponse({ ok: false, status: "rejected", message: "Missing signature headers" });
    }

    var props = PropertiesService.getScriptProperties();
    var secret = String(props.getProperty("TRACO_SIGNING_SECRET") || "").trim();
    var sheetId = String(props.getProperty("TRACO_SHEET_ID") || "").trim();
    if (!secret || !sheetId) {
      return jsonResponse({ ok: false, status: "rejected", message: "Gateway properties not configured" });
    }

    // 1. Verify timestamp freshness (replay window)
    var nowSec = Math.floor(Date.now() / 1000);
    var reqSec = parseInt(timestamp, 10);
    if (isNaN(reqSec) || Math.abs(nowSec - reqSec) > MAX_SKEW_SECONDS) {
      return jsonResponse({ ok: false, status: "rejected", message: "Expired request timestamp" });
    }

    // 2. Verify HMAC-SHA256 signature
    var expectedSig = computeHmacHex(secret, timestamp + "." + nonce + "." + rawPayload);
    if (!constantTimeEqual(expectedSig, signature.toLowerCase())) {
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

    // Handle read-only, non-mutating connectivity ping
    if (mutation.action === "ping") {
      return handlePingCheck(sheetId);
    }

    var opId = String(mutation.operation_id || "").trim();
    if (!opId) {
      return jsonResponse({ ok: false, status: "rejected", message: "Missing operation_id" });
    }

    var ss = SpreadsheetApp.openById(sheetId);

    // 5. Idempotency check against AuditLogs
    var auditSheet = ss.getSheetByName("AuditLogs");
    if (!auditSheet) {
      return jsonResponse({ ok: false, status: "rejected", message: "Missing sheet: AuditLogs" });
    }
    if (hasOperationId(auditSheet, opId)) {
      return jsonResponse({
        ok: true,
        status: "duplicate_operation",
        operation_id: opId,
        message: "Operation already committed"
      });
    }

    // 6. Validate headers for every targeted sheet before mutating
    var updates = mutation.updates || [];
    var appends = mutation.appends || [];
    if (mutation.headers) {
      validateTargetedHeaders(ss, mutation.headers, updates, appends);
    }

    // 7. Commit updates, appends, and audit log atomically via Sheets API v4 batchUpdate,
    //    or under LockService with SpreadsheetApp raw text formatting as fallback.
    if (typeof Sheets !== "undefined" && Sheets.Spreadsheets && Sheets.Spreadsheets.Values) {
      commitAtomicBatchUpdate(sheetId, ss, updates, appends, mutation.audit);
    } else {
      for (var u = 0; u < updates.length; u++) {
        applySheetUpdate(ss, updates[u]);
      }
      for (var a = 0; a < appends.length; a++) {
        applySheetAppend(ss, appends[a]);
      }
      if (mutation.audit) {
        appendRawRow(auditSheet, mutation.audit);
      }
      SpreadsheetApp.flush();
    }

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

function handlePingCheck(sheetId) {
  var pingSs = SpreadsheetApp.openById(sheetId);
  var missing = [];
  var verified = 0;
  for (var i = 0; i < REQUIRED_SHEETS.length; i++) {
    if (pingSs.getSheetByName(REQUIRED_SHEETS[i])) {
      verified++;
    } else {
      missing.push(REQUIRED_SHEETS[i]);
    }
  }
  if (missing.length > 0) {
    return jsonResponse({
      ok: false,
      status: "rejected",
      message: "Schema not initialized. Missing sheets: " + missing.join(", ")
    });
  }
  var missingOptional = [];
  var v11Ready = true;
  for (var j = 0; j < OPTIONAL_V1_1_SHEETS.length; j++) {
    if (pingSs.getSheetByName(OPTIONAL_V1_1_SHEETS[j])) {
      verified++;
    } else {
      v11Ready = false;
      missingOptional.push(OPTIONAL_V1_1_SHEETS[j]);
    }
  }
  var v12Ready = true;
  for (var k = 0; k < OPTIONAL_V1_2_SHEETS.length; k++) {
    if (pingSs.getSheetByName(OPTIONAL_V1_2_SHEETS[k])) {
      verified++;
    } else {
      v12Ready = false;
      missingOptional.push(OPTIONAL_V1_2_SHEETS[k]);
    }
  }
  var sheetsServiceEnabled =
    typeof Sheets !== "undefined" &&
    Boolean(Sheets && Sheets.Spreadsheets && Sheets.Spreadsheets.Values);

  return jsonResponse({
    ok: true,
    status: "pong",
    schema_version: GATEWAY_SCHEMA_VERSION,
    sheets_verified: verified,
    v1_1_savings_sheets_ready: v11Ready,
    v1_2_wishlist_sheet_ready: v12Ready,
    missing_optional_sheets: missingOptional,
    sheets_service_enabled: sheetsServiceEnabled
  });
}

function validateTargetedHeaders(ss, expectedHeadersMap, updates, appends) {
  var checked = {};
  var i, sheetName;

  for (i = 0; i < updates.length; i++) {
    sheetName = updates[i].sheet;
    if (!checked[sheetName]) {
      assertSingleSheetHeader(ss, sheetName, expectedHeadersMap[sheetName]);
      checked[sheetName] = true;
    }
  }
  for (i = 0; i < appends.length; i++) {
    sheetName = appends[i].sheet;
    if (!checked[sheetName]) {
      assertSingleSheetHeader(ss, sheetName, expectedHeadersMap[sheetName]);
      checked[sheetName] = true;
    }
  }
}

function assertSingleSheetHeader(ss, sheetName, expectedHeaders) {
  if (!expectedHeaders) return;
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error("Missing sheet: " + sheetName);
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol < expectedHeaders.length) {
    throw new Error("Incomplete header on sheet: " + sheetName);
  }
  var actual = sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0];
  for (var c = 0; c < expectedHeaders.length; c++) {
    if (String(actual[c] || "").trim() !== String(expectedHeaders[c])) {
      throw new Error("Header mismatch on sheet " + sheetName + " column " + (c + 1));
    }
  }
}

function ensureSheetCapacity(sheet, requiredLastRow) {
  var maxRows = sheet.getMaxRows();
  if (requiredLastRow > maxRows) {
    sheet.insertRowsAfter(maxRows, requiredLastRow - maxRows + 25);
  }
}

function commitAtomicBatchUpdate(sheetId, ss, updates, appends, auditRow) {
  var valueRanges = [];
  var nextRowBySheet = {};

  for (var u = 0; u < updates.length; u++) {
    var upd = updates[u];
    var sheet = ss.getSheetByName(upd.sheet);
    if (!sheet) throw new Error("Missing sheet: " + upd.sheet);
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) {
      throw new Error("Record not found for update: " + upd.idValue);
    }

    var headers = data[0];
    var idColIdx = headers.indexOf(upd.idColumn);
    if (idColIdx === -1) throw new Error("Column not found: " + upd.idColumn);

    var found = false;
    for (var r = 1; r < data.length; r++) {
      if (String(data[r][idColIdx]) === String(upd.idValue)) {
        found = true;
        var keys = Object.keys(upd.updates);
        for (var k = 0; k < keys.length; k++) {
          var colName = keys[k];
          var colIdx = headers.indexOf(colName);
          if (colIdx === -1) throw new Error("Update column not found: " + colName);
          var a1Col = columnToLetter(colIdx + 1);
          valueRanges.push({
            range: upd.sheet + "!" + a1Col + (r + 1),
            values: [[upd.updates[colName]]]
          });
        }
        break;
      }
    }
    if (!found) {
      throw new Error("Record not found for update: " + upd.idValue);
    }
  }

  for (var a = 0; a < appends.length; a++) {
    var app = appends[a];
    var appSheet = ss.getSheetByName(app.sheet);
    if (!appSheet) throw new Error("Missing sheet: " + app.sheet);
    var rows = app.rows || [];
    if (rows.length === 0) continue;

    var startRow = nextRowBySheet[app.sheet] || (appSheet.getLastRow() + 1);
    var endRow = startRow + rows.length - 1;
    ensureSheetCapacity(appSheet, endRow);
    nextRowBySheet[app.sheet] = endRow + 1;

    var endCol = columnToLetter(rows[0].length);
    valueRanges.push({
      range: app.sheet + "!A" + startRow + ":" + endCol + endRow,
      values: rows
    });
  }

  if (auditRow) {
    var auditSheet = ss.getSheetByName("AuditLogs");
    if (auditSheet) {
      var auditRowNum = nextRowBySheet["AuditLogs"] || (auditSheet.getLastRow() + 1);
      ensureSheetCapacity(auditSheet, auditRowNum);
      var auditEndCol = columnToLetter(auditRow.length);
      valueRanges.push({
        range: "AuditLogs!A" + auditRowNum + ":" + auditEndCol + auditRowNum,
        values: [auditRow]
      });
    }
  }

  if (valueRanges.length > 0) {
    Sheets.Spreadsheets.Values.batchUpdate(
      {
        valueInputOption: "RAW",
        data: valueRanges
      },
      sheetId
    );
  }
}

function columnToLetter(colNum) {
  var temp, letter = "";
  while (colNum > 0) {
    temp = (colNum - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    colNum = (colNum - temp - 1) / 26;
  }
  return letter;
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

function appendRawRow(sheet, row) {
  var nextRow = sheet.getLastRow() + 1;
  var range = sheet.getRange(nextRow, 1, 1, row.length);
  range.setNumberFormat("@");
  range.setValues([row]);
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
  if (data.length < 2) {
    throw new Error("Record not found for update: " + updateOp.idValue);
  }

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
