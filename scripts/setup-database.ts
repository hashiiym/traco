import { loadLocalEnvFiles } from "./load-env";
import { ensureSpreadsheetSchema } from "../src/lib/google-sheets/client";

async function main() {
  loadLocalEnvFiles();
  console.log("Initializing TRACO_DATABASE Google Sheets schema...");
  const result = await ensureSpreadsheetSchema();
  console.log(
    "Created sheets:",
    result.createdSheets.length ? result.createdSheets.join(", ") : "None"
  );
  console.log(
    "Initialized headers:",
    result.initializedHeaders.length
      ? result.initializedHeaders.join(", ")
      : "None"
  );
  console.log(
    "Validated existing sheets:",
    result.validatedSheets.length ? result.validatedSheets.join(", ") : "None"
  );
  console.log("Database setup complete.");
}

main().catch((err) => {
  console.error("Failed to setup TRACO_DATABASE:", err instanceof Error ? err.message : err);
  process.exit(1);
});
