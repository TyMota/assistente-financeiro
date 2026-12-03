import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  store: {
    listInvestmentOperations: vi.fn(), listInvestmentAssets: vi.fn(), listAccounts: vi.fn(),
    listAll: vi.fn(), listAccountTransfers: vi.fn(), saveInvestmentBundle: vi.fn(),
  },
}));
vi.mock("../store", () => ({ getStore: () => mocks.store }));

import { updateInvestmentOperation } from "../investments";

afterEach(() => vi.clearAllMocks());

describe("edição de operações de investimento", () => {
  it("recalcula as duas posições e atualiza o mesmo lançamento financeiro ao trocar o ativo", async () => {
    const assets = [
      { id: "a", ticker: "PETR4", name: "Petrobras", type: "stock", quantity: 10, averagePriceCents: 1000, acquiredAt: "2026-01-01" },
      { id: "b", ticker: "VALE3", name: "Vale", type: "stock", quantity: 0, averagePriceCents: 0, acquiredAt: "2026-01-01" },
    ];
    mocks.store.listInvestmentOperations.mockResolvedValue([{ id: "op", assetId: "a", ticker: "PETR4", type: "buy", quantity: 10,
      unitPriceCents: 1000, date: "2026-01-01", accountId: "cash", cashTransactionId: "cash-tx" }]);
    mocks.store.listInvestmentAssets.mockResolvedValue(assets);
    mocks.store.listAccounts.mockResolvedValue([{ id: "cash", name: "Conta", type: "checking", icon: "Wallet", initialBalanceCents: 100000, isDefault: true }]);
    mocks.store.listAll.mockResolvedValue([]);
    mocks.store.listAccountTransfers.mockResolvedValue([]);

    await updateInvestmentOperation("user", "op", { assetId: "b", type: "buy", quantity: 5,
      unitPriceCents: 2000, date: "2099-01-01", accountId: "cash" });

    const [, operation, updatedAssets, cashTx] = mocks.store.saveInvestmentBundle.mock.calls[0];
    expect(operation).toMatchObject({ id: "op", ticker: "VALE3", cashTransactionId: "cash-tx" });
    expect(updatedAssets).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "a", quantity: 0, averagePriceCents: 0 }),
      expect.objectContaining({ id: "b", quantity: 5, averagePriceCents: 2000 }),
    ]));
    expect(cashTx).toMatchObject({ id: "cash-tx", amountCents: 10000, category: "investment" });
  });
});
