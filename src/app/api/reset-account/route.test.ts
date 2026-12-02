import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  doc: vi.fn((path: string) => ({ path })),
  recursiveDelete: vi.fn(),
  deleteFiles: vi.fn(),
}));

vi.mock("@/lib/firebaseAdmin", () => ({
  getFirebaseAdminAuth: () => ({ verifyIdToken: mocks.verifyIdToken }),
  getFirebaseAdminFirestore: () => ({
    doc: mocks.doc,
    recursiveDelete: mocks.recursiveDelete,
  }),
  getFirebaseAdminBucket: () => ({ deleteFiles: mocks.deleteFiles }),
}));

import { POST } from "./route";

describe("POST /api/reset-account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyIdToken.mockResolvedValue({ uid: "user-authenticated" });
    mocks.recursiveDelete.mockResolvedValue(undefined);
    mocks.deleteFiles.mockResolvedValue(undefined);
  });

  it("remove somente a árvore e os arquivos do UID verificado, ignorando UIDs enviados pelo cliente", async () => {
    const response = await POST(
      new Request("http://localhost/api/reset-account", {
        method: "POST",
        headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
        body: JSON.stringify({ uid: "other-user" }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.verifyIdToken).toHaveBeenCalledExactlyOnceWith("valid-token");
    expect(mocks.doc).toHaveBeenCalledExactlyOnceWith("users/user-authenticated");
    expect(mocks.deleteFiles).toHaveBeenNthCalledWith(1, {
      prefix: "users/user-authenticated/",
      force: true,
    });
    expect(mocks.deleteFiles).toHaveBeenNthCalledWith(2, {
      prefix: "user-authenticated/",
      force: true,
    });
    expect(mocks.doc).not.toHaveBeenCalledWith("users/other-user");
  });

  it("rejeita chamadas sem token antes de acessar os dados", async () => {
    const response = await POST(new Request("http://localhost/api/reset-account", { method: "POST" }));
    expect(response.status).toBe(401);
    expect(mocks.verifyIdToken).not.toHaveBeenCalled();
    expect(mocks.recursiveDelete).not.toHaveBeenCalled();
  });

  it("rejeita token inválido sem iniciar a exclusão", async () => {
    mocks.verifyIdToken.mockRejectedValue(new Error("invalid token"));
    const response = await POST(
      new Request("http://localhost/api/reset-account", {
        method: "POST",
        headers: { Authorization: "Bearer invalid-token" },
      }),
    );
    expect(response.status).toBe(401);
    expect(mocks.recursiveDelete).not.toHaveBeenCalled();
  });
});
