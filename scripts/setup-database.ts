import { ensureSpreadsheetSchema } from "../src/lib/google-sheets/client";

async function main() {
  console.log("Initializing TRACO_DATABASE Google Sheets schema...");
  const result = await ensureSpreadsheetSchema();
  console.log("Created sheets:", result.createdSheets.length ? result.createdSheets.join(", ") : "None");
  console.log(
    "Initialized headers:",
    result.initializedHeaders.length ? result.initializedHeaders.join(", ") : "None"
  );
  console.log("Database setup complete.");
}

main().catch((err) => {
  console.error("Failed to setup TRACO_DATABASE:", err);
  process.exit(1);
});
