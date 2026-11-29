import readline from "node:readline/promises";
import { stdin as defaultInput, stdout as defaultOutput } from "node:process";
import { pathToFileURL } from "node:url";
import {
  AUTH_CONSTRAINTS,
  isValidEmail,
  isValidPhoneNumber,
  normalizeNigerianPhone,
} from "@chovia/validation";
import { disconnectDatabase, prisma } from "../src/database/prisma.js";
import { hashPassword } from "../src/utils/password.js";

export interface AdminBootstrapInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword?: string;
}

export interface AdminBootstrapResult {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "ADMIN";
  status: "ACTIVE";
  emailVerified: boolean;
  createdAt: string;
}

export interface BootstrapPromptIO {
  askText: (question: string) => Promise<string>;
  askHidden: (question: string) => Promise<string>;
  close?: () => void;
}

export function validateAdminBootstrapInput(raw: AdminBootstrapInput): {
  name: string;
  email: string;
  phone: string;
  password: string;
} {
  const name = raw.name.trim();
  if (name.length < 2 || name.length > 120) {
    throw new Error("Administrator name must be between 2 and 120 characters.");
  }

  const email = raw.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    throw new Error("Enter a valid administrator email address.");
  }

  const normalizedPhone = normalizeNigerianPhone(raw.phone.trim());
  if (!normalizedPhone || !isValidPhoneNumber(normalizedPhone)) {
    throw new Error(
      "Phone number must be a valid Nigerian local number (e.g. 08031234567) or E.164 format (+234...)."
    );
  }

  const password = raw.password;
  if (
    password.length < AUTH_CONSTRAINTS.password.minLength ||
    password.length > AUTH_CONSTRAINTS.password.maxLength ||
    !AUTH_CONSTRAINTS.password.pattern.test(password)
  ) {
    throw new Error(AUTH_CONSTRAINTS.password.message);
  }

  if (raw.confirmPassword !== undefined && raw.confirmPassword !== password) {
    throw new Error("Passwords do not match.");
  }

  return {
    name,
    email,
    phone: normalizedPhone,
    password,
  };
}

export async function readHiddenInput(
  promptLabel: string,
  input: NodeJS.ReadStream = defaultInput,
  output: NodeJS.WriteStream = defaultOutput
): Promise<string> {
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== "function") {
    throw new Error(
      "Interactive TTY terminal is required so password input remains hidden. Run this command directly in Windows PowerShell or a local terminal."
    );
  }

  output.write(promptLabel);

  return new Promise<string>((resolve, reject) => {
    const wasRaw = Boolean(input.isRaw);
    let buffer = "";

    const cleanup = () => {
      input.removeListener("data", onData);
      input.setRawMode(wasRaw);
      input.pause();
    };

    const onData = (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");

      for (const ch of text) {
        if (ch === "\u0003") {
          cleanup();
          output.write("\n");
          reject(new Error("Administrator bootstrap cancelled by user."));
          return;
        }
        if (ch === "\r" || ch === "\n") {
          cleanup();
          output.write("\n");
          resolve(buffer);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (buffer.length > 0) {
            buffer = buffer.slice(0, -1);
          }
          continue;
        }
        // Ignore non-printable control characters
        if (ch.charCodeAt(0) < 32) {
          continue;
        }
        buffer += ch;
      }
    };

    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

export async function createFirstAdmin(
  rawInput: AdminBootstrapInput
): Promise<AdminBootstrapResult> {
  const existingAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  if (existingAdmin) {
    throw new Error("An ADMIN account already exists. Refusing to bootstrap another admin.");
  }

  const validated = validateAdminBootstrapInput(rawInput);
  const passwordHash = await hashPassword(validated.password);
  const verifiedAt = new Date();

  const createdUser = await prisma.$transaction(async (tx) => {
    // Re-check inside transaction to avoid concurrent bootstrap races
    const txExistingAdmin = await tx.user.findFirst({
      where: { role: "ADMIN" },
      select: { id: true },
    });
    if (txExistingAdmin) {
      throw new Error("An ADMIN account already exists. Refusing to bootstrap another admin.");
    }

    const conflictingUser = await tx.user.findFirst({
      where: {
        OR: [{ email: validated.email }, { phone: validated.phone }],
      },
      select: { id: true, email: true, phone: true },
    });

    if (conflictingUser) {
      if (conflictingUser.email === validated.email) {
        throw new Error(
          `Email "${validated.email}" already belongs to an existing account. Use a dedicated administrator email.`
        );
      }
      throw new Error(
        `Phone "${validated.phone}" already belongs to an existing account. Use a dedicated administrator phone number.`
      );
    }

    const user = await tx.user.create({
      data: {
        name: validated.name,
        email: validated.email,
        phone: validated.phone,
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
        emailVerified: true,
        emailVerifiedAt: verifiedAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "CREATE",
        entityType: "User",
        entityId: user.id,
        after: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          emailVerified: user.emailVerified,
        },
        metadata: {
          source: "cli_bootstrap",
        },
      },
    });

    return user;
  });

  return {
    id: createdUser.id,
    name: createdUser.name,
    email: createdUser.email,
    phone: createdUser.phone,
    role: "ADMIN",
    status: "ACTIVE",
    emailVerified: createdUser.emailVerified,
    createdAt: createdUser.createdAt.toISOString(),
  };
}

export async function runBootstrapCli(io?: BootstrapPromptIO): Promise<AdminBootstrapResult> {
  // Fail fast before prompting if an ADMIN account already exists
  const existingAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  if (existingAdmin) {
    throw new Error("An ADMIN account already exists. Aborting first-admin bootstrap.");
  }

  let promptIO: BootstrapPromptIO;
  let rl: readline.Interface | null = null;

  if (io) {
    promptIO = io;
  } else {
    if (!defaultInput.isTTY || !defaultOutput.isTTY) {
      throw new Error(
        "Interactive TTY terminal is required so password input remains hidden. Run this script directly in Windows PowerShell or a local terminal."
      );
    }
    rl = readline.createInterface({ input: defaultInput, output: defaultOutput });
    promptIO = {
      askText: (question) => rl!.question(question),
      askHidden: async (question) => {
        // Pause readline briefly so raw mode captures password without echoing characters
        rl!.pause();
        try {
          return await readHiddenInput(question, defaultInput, defaultOutput);
        } finally {
          rl!.resume();
        }
      },
      close: () => rl?.close(),
    };
  }

  try {
    const name = await promptIO.askText("Administrator full name: ");
    const email = await promptIO.askText("Administrator email: ");
    const phone = await promptIO.askText(
      "Administrator phone (Nigerian 080... or E.164 +234...): "
    );
    const password = await promptIO.askHidden("Administrator password (hidden): ");
    const confirmPassword = await promptIO.askHidden("Confirm password (hidden): ");

    return await createFirstAdmin({
      name,
      email,
      phone,
      password,
      confirmPassword,
    });
  } finally {
    promptIO.close?.();
  }
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMainModule) {
  runBootstrapCli()
    .then((admin) => {
      console.log("\n[SUCCESS] First CHOVIA administrator created:");
      console.log(`  ID:             ${admin.id}`);
      console.log(`  Name:           ${admin.name}`);
      console.log(`  Email:          ${admin.email}`);
      console.log(`  Phone:          ${admin.phone}`);
      console.log(`  Role:           ${admin.role}`);
      console.log(`  Status:         ${admin.status}`);
      console.log(`  Email Verified: ${admin.emailVerified}`);
      console.log("\nNext step: Sign in at http://localhost:3002/login");
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : "Failed to bootstrap administrator.";
      console.error(`\n[ERROR] ${message}`);
      process.exitCode = 1;
    })
    .finally(() => disconnectDatabase());
}
