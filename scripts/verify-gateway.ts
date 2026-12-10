import { loadLocalEnvFiles } from "./load-env";
import { verifyAppsScriptGatewayConnectivity } from "../src/lib/google-sheets/apps-script-gateway";

async function main() {
  loadLocalEnvFiles();
  console.log("Sending non-mutating HMAC-signed ping to Apps Script gateway...");
  const result = await verifyAppsScriptGatewayConnectivity();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok || result.status !== "pong") {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(
    "Apps Script gateway ping failed:",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
