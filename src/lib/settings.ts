import { getStore } from "./store";
import type { UserSettings } from "./types";

export async function getSettings(uid: string): Promise<UserSettings> {
  return getStore().getSettings(uid);
}

/** Define (ou remove, com null) o teto mensal de uma categoria. */
export async function setBudget(
  uid: string,
  category: string,
  cents: number | null,
): Promise<UserSettings> {
  const store = getStore();
  const current = await store.getSettings(uid);
  const budgets = { ...current.budgets };
  if (cents && cents > 0) budgets[category] = cents;
  else delete budgets[category];
  const next: UserSettings = { ...current, budgets };
  await store.saveSettings(uid, next);
  return next;
}
