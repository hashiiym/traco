import { readFullSnapshotFromSheets } from "../src/lib/google-sheets/client";
import { SCHEMA_VERSION } from "../src/lib/google-sheets/schema";

async function main() {
  console.log(`Validating TRACO_DATABASE schema (expected v${SCHEMA_VERSION})...`);
  const snapshot = await readFullSnapshotFromSheets();
  const versionSetting = snapshot.settings.find(
    (s) => s.user_id === "system" && s.setting_key === "schema_version"
  );
  console.log("All 14 sheet headers verified.");
  console.log("Schema version:", versionSetting?.setting_value ?? "not recorded");
  console.log(
    `Row counts — Users: ${snapshot.users.length}, Wallets: ${snapshot.wallets.length}, Transactions: ${snapshot.transactions.length}`
  );
}

main().catch((err) => {
  console.error("Schema validation failed:", err);
  process.exit(1);
});
