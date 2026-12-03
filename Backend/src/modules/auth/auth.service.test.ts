import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    user: {
      findUnique: vi.fn(),
    },
    refreshToken: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));
vi.mock("../../config/database", () => ({
  default: prismaMock,
}));
import {
  loginUser,
  logoutUser,
  refreshCookieName,
  registerUser,
  rotateRefreshToken,
} from "./auth.service";
const user = {
  id: "user-1",
  organizationId: "org-1",
  name: "Test User",
  email: "test@example.com",
  passwordHash: "$2a$12$test-hash",
  role: UserRole.ORGANIZATION_ADMIN,
  isActive: true,
};
const txMock = {
  organization: {
    create: vi.fn(),
  },
  user: {
    create: vi.fn(),
  },
  refreshToken: {
    updateMany: vi.fn(),
    create: vi.fn(),
  },
};
describe("auth.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  describe("registerUser", () => {
    it("creates an organization and its admin user in a transaction", async () => {
      txMock.organization.create.mockResolvedValue({ id: "org-1" });
      txMock.user.create.mockResolvedValue({
        id: "user-1",
        name: "Test User",
        email: "test@example.com",
        role: UserRole.ORGANIZATION_ADMIN,
        organizationId: "org-1",
      });
      prismaMock.$transaction.mockImplementation(
        async (callback: (tx: typeof txMock) => Promise<unknown>) =>
          callback(txMock),
      );
      const result = await registerUser({
        organizationName: "Test Organization",
        name: "Test User",
        email: "test@example.com",
        password: "TestPassword123",
      });
      expect(prismaMock.$transaction).toHaveBeenCalledOnce();
      expect(txMock.organization.create).toHaveBeenCalledWith({
        data: { name: "Test Organization" },
      });
      expect(txMock.user.create).toHaveBeenCalled();
      expect(txMock.user.create.mock.calls[0][0].data).toMatchObject({
        organizationId: "org-1",
        name: "Test User",
        email: "test@example.com",
        role: UserRole.ORGANIZATION_ADMIN,
      });
      expect(
        txMock.user.create.mock.calls[0][0].data.passwordHash,
      ).not.toBe("TestPassword123");
      expect(result).toMatchObject({
        id: "user-1",
        organizationId: "org-1",
      });
    });
  });
  describe("loginUser", () => {
    it("rejects a user who does not exist", async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);
      await expect(
        loginUser({
          organizationId: "org-1",
          email: "missing@example.com",
          password: "TestPassword123",
        }),
      ).rejects.toThrow("Invalid organization, email, or password.");
    });
    it("rejects an inactive user", async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        ...user,
        isActive: false,
      });
      await expect(
        loginUser({
          organizationId: "org-1",
          email: user.email,
          password: "TestPassword123",
        }),
      ).rejects.toThrow("Invalid organization, email, or password.");
    });
    it("rejects an incorrect password", async () => {
      prismaMock.user.findUnique.mockResolvedValue(user);
      await expect(
        loginUser({
          organizationId: "org-1",
          email: user.email,
          password: "WrongPassword123",
        }),
      ).rejects.toThrow("Invalid organization, email, or password.");
    });
    it("creates a refresh token and returns an access token on successful login", async () => {
      const passwordHash = await bcrypt.hash("TestPassword123", 4);
      prismaMock.user.findUnique.mockResolvedValue({ ...user, passwordHash });
      prismaMock.refreshToken.create.mockResolvedValue({});
      const result = await loginUser({
        organizationId: "org-1",
        email: user.email,
        password: "TestPassword123",
      });
      expect(result.accessToken).toEqual(expect.any(String));
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.user).toMatchObject({
        id: user.id,
        email: user.email,
        organizationId: user.organizationId,
        role: user.role,
      });
      expect(prismaMock.refreshToken.create).toHaveBeenCalledOnce();
    });
  });
  describe("rotateRefreshToken", () => {
    it("rejects an unknown refresh token", async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue(null);
      await expect(
        rotateRefreshToken("unknown-token"),
      ).rejects.toThrow("Invalid or expired refresh token.");
    });
    it("rejects a revoked refresh token", async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: "refresh-1",
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        user,
      });
      await expect(
        rotateRefreshToken("revoked-token"),
      ).rejects.toThrow("Invalid or expired refresh token.");
    });
    it("rejects an expired refresh token", async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: "refresh-1",
        revokedAt: null,
        expiresAt: new Date(Date.now() - 60_000),
        user,
      });
      await expect(
        rotateRefreshToken("expired-token"),
      ).rejects.toThrow("Invalid or expired refresh token.");
    });
    it("rejects a refresh token belonging to an inactive user", async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: "refresh-1",
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { ...user, isActive: false },
      });
      await expect(
        rotateRefreshToken("inactive-user-token"),
      ).rejects.toThrow("Invalid or expired refresh token.");
    });
    it("rejects a token that has already been used", async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: "refresh-1",
        userId: user.id,
        organizationId: user.organizationId,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user,
      });
      txMock.refreshToken.updateMany.mockResolvedValue({ count: 0 });
      prismaMock.$transaction.mockImplementation(
        async (callback: (tx: typeof txMock) => Promise<unknown>) =>
          callback(txMock),
      );
      await expect(
        rotateRefreshToken("already-used-token"),
      ).rejects.toThrow("Refresh token has already been used.");
    });
    it("rotates a valid refresh token successfully", async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: "refresh-1",
        userId: user.id,
        organizationId: user.organizationId,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user,
      });
      txMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      txMock.refreshToken.create.mockResolvedValue({});
      prismaMock.$transaction.mockImplementation(
        async (callback: (tx: typeof txMock) => Promise<unknown>) =>
          callback(txMock),
      );
      const result = await rotateRefreshToken("valid-refresh-token");
      expect(result.accessToken).toEqual(expect.any(String));
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.refreshToken).not.toBe("valid-refresh-token");
      expect(txMock.refreshToken.updateMany).toHaveBeenCalledOnce();
      expect(txMock.refreshToken.create).toHaveBeenCalledOnce();
    });
  });
  describe("logoutUser", () => {
    it("does nothing when no refresh token is provided", async () => {
      await logoutUser();
      expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
    });
    it("revokes the supplied refresh token", async () => {
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      await logoutUser("logout-token");
      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledOnce();
    });
  });
  it("exports the expected refresh cookie name", () => {
    expect(refreshCookieName).toBe("deskops_refresh_token");
  });
});


