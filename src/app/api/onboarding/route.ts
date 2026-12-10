import { NextRequest } from "next/server";
import { OnboardingSchema } from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `onboarding:${user.user_id}`);

    const body = await req.json();
    const parsed = OnboardingSchema.parse(body);

    const result = await service.completeOnboarding(user.user_id, {
      operation_id: parsed.operation_id,
      display_name: parsed.display_name,
      opening_balance_at: parsed.opening_balance_at,
      cash_wallet_name: parsed.cash_wallet_name,
      cash_opening_balance_paise: parsed.cash_opening_balance_paise,
      bank_wallets: parsed.bank_wallets,
      monthly_budget_paise: parsed.monthly_budget_paise,
      existing_debts: parsed.existing_debts,
    });

    return privateJson(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
