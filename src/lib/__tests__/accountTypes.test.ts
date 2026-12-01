import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountTypeOption, FinancialAccount } from "../types";

const { state, fakeStore } = vi.hoisted(() => {
  const state: { types: AccountTypeOption[]; accounts: FinancialAccount[] } = { types: [], accounts: [] };
  const fakeStore = {
    newId: () => "new-account-type",
    listAccountTypes: async () => state.types,
    saveAccountType: async (_uid: string, type: AccountTypeOption) => {
      state.types = [...state.types.filter((item) => item.id !== type.id), type];
    },
    deleteAccountType: async (_uid: string, id: string) => {
      state.types = state.types.filter((item) => item.id !== id);
    },
    listAccounts: async () => state.accounts,
    saveAccount: async (_uid: string, account: FinancialAccount) => {
      state.accounts = [...state.accounts.filter((item) => item.id !== account.id), account];
    },
  };
  return { state, fakeStore };
});

vi.mock("../store", () => ({ getStore: () => fakeStore }));

import { deleteAccountType, listAccountTypes, saveAccountType } from "../accountTypes";
import { saveAccount } from "../financialAccounts";

describe("tipos de conta", () => {
  beforeEach(() => {
    state.types = [];
    state.accounts = [];
  });

  it("inclui Investimento nos tipos padrão", async () => {
    expect((await listAccountTypes("u1")).map((item) => item.id)).toContain("investment");
  });

  it("cria e edita nome, cor e ícone", async () => {
    await saveAccountType("u1", { label: "Reserva", color: "#334455", icon: "Gem" });
    const created = (await listAccountTypes("u1")).find((item) => item.id === "new-account-type");
    expect(created).toMatchObject({ label: "Reserva", color: "#334455", icon: "Gem" });

    await saveAccountType("u1", { label: "Reserva longa", color: "#112233", icon: "Coins" }, "new-account-type");
    expect((await listAccountTypes("u1")).find((item) => item.id === "new-account-type")).toMatchObject({ label: "Reserva longa", color: "#112233", icon: "Coins" });
  });

  it("exclui tipos sem contas e exige reclassificação quando há contas vinculadas", async () => {
    await saveAccountType("u1", { label: "Reserva", color: "#334455", icon: "Gem" });
    await expect(deleteAccountType("u1", "new-account-type")).resolves.toBeUndefined();
    expect((await listAccountTypes("u1")).some((item) => item.id === "new-account-type")).toBe(false);

    await saveAccountType("u1", { label: "Reserva", color: "#334455", icon: "Gem" });
    await saveAccount("u1", { name: "Conta reserva", icon: "Wallet", initialBalanceCents: 12_000, type: "new-account-type", isDefault: true });
    await expect(deleteAccountType("u1", "new-account-type")).rejects.toThrow("Transfira as contas vinculadas");
    await deleteAccountType("u1", "new-account-type", "checking");
    expect(state.accounts[0].type).toBe("checking");
  });

  it("permite selecionar tipos dinâmicos ao cadastrar uma conta", async () => {
    await saveAccountType("u1", { label: "Reserva", color: "#334455", icon: "Gem" });
    await saveAccount("u1", { name: "Minha reserva", icon: "Wallet", initialBalanceCents: 20_000, type: "new-account-type", isDefault: true });
    expect(state.accounts[0]).toMatchObject({ type: "new-account-type", isDefault: true });
  });
});
