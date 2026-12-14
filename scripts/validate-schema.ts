import { loadLocalEnvFiles } from "./load-env";
import {
  readFullSnapshotFromSheets,
  verifyGoogleSheetsConnectivity,
} from "../src/lib/google-sheets/client";
import { SCHEMA_VERSION } from "../src/lib/google-sheets/schema";

async function main() {
  loadLocalEnvFiles();
  console.log(`Validating TRACO_DATABASE schema (expected v${SCHEMA_VERSION})...`);
  const conn = await verifyGoogleSheetsConnectivity();
  const snapshot = await readFullSnapshotFromSheets();
  const versionSetting = snapshot.settings.find(
    (s) => s.user_id === "system" && s.setting_key === "schema_version"
  );
  console.log(
    `Verified ${conn.sheets_verified} sheets cleanly (v1.1 savings: ${conn.v1_1_savings_sheets_ready}, v1.2 wishlist: ${conn.v1_2_wishlist_sheet_ready}).`
  );
  if (conn.missing_optional_sheets?.length) {
    console.log(
      `Note: Run "npm run db:setup" to create feature sheets: ${conn.missing_optional_sheets.join(", ")}`
    );
  }
  console.log("Recorded schema version:", versionSetting?.setting_value ?? "not recorded");
  console.log(
    `Row counts — Users: ${snapshot.users.length}, Wallets: ${snapshot.wallets.length}, Transactions: ${snapshot.transactions.length}, Wishlist: ${snapshot.wishlist.length}`
  );
}

main().catch((err) => {
  console.error("Schema validation failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
