/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import * as passwordUtils from "../utils/password.js";
import {
  createFirstAdmin,
  readHiddenInput,
  runBootstrapCli,
  validateAdminBootstrapInput,
} from "../../scripts/bootstrap-admin.js";

describe("CLI First-Admin Bootstrap Script", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("validates and normalizes Nigerian local phone numbers, email casing, and password constraints", () => {
    const valid = validateAdminBootstrapInput({
      name: "  Adaeze Nwosu ",
      email: "  Admin@Chovia.NG ",
      phone: "0803 123 4567",
      password: "AdminPass123!",
      confirmPassword: "AdminPass123!",
    });

    expect(valid.name).toBe("Adaeze Nwosu");
    expect(valid.email).toBe("admin@chovia.ng");
    expect(valid.phone).toBe("+2348031234567");

    expect(() =>
      validateAdminBootstrapInput({
        name: "Adaeze",
        email: "not-an-email",
        phone: "08031234567",
        password: "AdminPass123!",
      }),
    ).toThrow(/valid administrator email/i);

    expect(() =>
      validateAdminBootstrapInput({
        name: "Adaeze",
        email: "admin@chovia.ng",
        phone: "12345",
        password: "AdminPass123!",
      }),
    ).toThrow(/phone number/i);

    expect(() =>
      validateAdminBootstrapInput({
        name: "Adaeze",
        email: "admin@chovia.ng",
        phone: "+2348031234567",
        password: "weak",
      }),
    ).toThrow(/at least 8 characters/i);

    expect(() =>
      validateAdminBootstrapInput({
        name: "Adaeze",
        email: "admin@chovia.ng",
        phone: "+2348031234567",
        password: "AdminPass123!",
        confirmPassword: "DifferentPass123!",
      }),
    ).toThrow(/do not match/i);
  });

  it("refuses to run if an ADMIN account already exists", async () => {
    vi.spyOn(prisma.user, "findFirst").mockResolvedValueOnce({ id: "existing-admin-id" } as any);

    await expect(
      runBootstrapCli({
        askText: vi.fn(),
        askHidden: vi.fn(),
      }),
    ).rejects.toThrow(/ADMIN account already exists/i);
  });

  it("refuses conflicting email or phone without modifying existing records", async () => {
    vi.spyOn(prisma.user, "findFirst").mockResolvedValueOnce(null);
    const txUserCreate = vi.fn();
    const txAuditCreate = vi.fn();

    vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
      cb({
        user: {
          findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({
            id: "cust-1",
            email: "existing@chovia.ng",
            phone: "+2348099999999",
          }),
          create: txUserCreate,
        },
        auditLog: { create: txAuditCreate },
      }),
    );

    await expect(
      createFirstAdmin({
        name: "Admin One",
        email: "existing@chovia.ng",
        phone: "08031234567",
        password: "AdminPass123!",
        confirmPassword: "AdminPass123!",
      }),
    ).rejects.toThrow(/already belongs to an existing account/i);

    expect(txUserCreate).not.toHaveBeenCalled();
    expect(txAuditCreate).not.toHaveBeenCalled();
  });

  it("creates verified ACTIVE ADMIN and AuditLog inside a single transaction without exposing secrets", async () => {
    const now = new Date("2026-11-27T18:00:00.000Z");
    const createdId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

    // runBootstrapCli and createFirstAdmin each perform an out-of-transaction
    // ADMIN lookup. Keep every lookup mocked so this unit test cannot fall
    // through to a developer database when the implementation adds a check.
    vi.spyOn(prisma.user, "findFirst").mockResolvedValue(null);
    const hashSpy = vi.spyOn(passwordUtils, "hashPassword").mockResolvedValue("$2b$10$hashedvalue");

    const txUserCreate = vi.fn().mockResolvedValue({
      id: createdId,
      name: "Adaeze Nwosu",
      email: "admin@chovia.ng",
      phone: "+2348031234567",
      passwordHash: "$2b$10$hashedvalue",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: true,
      emailVerifiedAt: now,
      createdAt: now,
    });
    const txAuditCreate = vi.fn().mockResolvedValue({ id: "audit-1" });

    vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
      cb({
        user: {
          findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null),
          create: txUserCreate,
        },
        auditLog: { create: txAuditCreate },
      }),
    );

    const askText = vi
      .fn()
      .mockResolvedValueOnce("Adaeze Nwosu")
      .mockResolvedValueOnce("Admin@Chovia.NG")
      .mockResolvedValueOnce("08031234567");
    const askHidden = vi
      .fn()
      .mockResolvedValueOnce("AdminPass123!")
      .mockResolvedValueOnce("AdminPass123!");

    const result = await runBootstrapCli({ askText, askHidden });

    expect(hashSpy).toHaveBeenCalledWith("AdminPass123!");
    expect(txUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Adaeze Nwosu",
          email: "admin@chovia.ng",
          phone: "+2348031234567",
          passwordHash: "$2b$10$hashedvalue",
          role: "ADMIN",
          status: "ACTIVE",
          emailVerified: true,
          emailVerifiedAt: expect.any(Date),
        }),
      }),
    );

    expect(txAuditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorUserId: createdId,
          action: "CREATE",
          entityType: "User",
          entityId: createdId,
          after: expect.objectContaining({
            role: "ADMIN",
            status: "ACTIVE",
            emailVerified: true,
          }),
          metadata: { source: "cli_bootstrap" },
        }),
      }),
    );

    expect(result).toEqual({
      id: createdId,
      name: "Adaeze Nwosu",
      email: "admin@chovia.ng",
      phone: "+2348031234567",
      role: "ADMIN",
      status: "ACTIVE",
      emailVerified: true,
      createdAt: now.toISOString(),
    });
    expect("passwordHash" in result).toBe(false);
    expect("password" in result).toBe(false);
  });

  it("refuses hidden password input when stdin/stdout is not an interactive TTY", async () => {
    const fakeInput = { isTTY: false } as unknown as NodeJS.ReadStream;
    const fakeOutput = { isTTY: false } as unknown as NodeJS.WriteStream;

    await expect(readHiddenInput("Password: ", fakeInput, fakeOutput)).rejects.toThrow(
      /Interactive TTY terminal is required/i,
    );
  });
});
