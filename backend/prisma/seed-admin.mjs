import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { PrismaClient } from "@prisma/client";

if (process.env.NODE_ENV === "production") {
  throw new Error("seed-admin.mjs is disabled when NODE_ENV=production.");
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Run with --env-file=backend/.env.");
}

const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@olivetrack.es")
  .trim()
  .toLowerCase();
const name = (process.env.SEED_ADMIN_NAME ?? "Local Technical Admin").trim();
const password = process.env.SEED_ADMIN_PASSWORD ?? "";

if (password.length < 10) {
  throw new Error("Set SEED_ADMIN_PASSWORD (at least 10 characters).");
}

function hashPassword(raw) {
  const N = 16384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scryptCallback(
      raw,
      salt,
      64,
      { N, r, p, maxmem: 64 * 1024 * 1024 },
      (err, derived) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(
          [
            "scrypt",
            N,
            r,
            p,
            salt.toString("base64url"),
            derived.toString("base64url"),
          ].join("$"),
        );
      },
    );
  });
}

const prisma = new PrismaClient();

try {
  const existing = await prisma.user.findUnique({
    where: { normalisedEmail: email },
  });
  if (existing && existing.systemRole !== "technical_administrator") {
    throw new Error(
      `Account '${email}' already exists with systemRole='${existing.systemRole}'. Refusing to elevate it.`,
    );
  }

  const now = new Date();
  const passwordHash = await hashPassword(password);

  const admin = await prisma.$transaction(async (tx) => {
    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: {
            name,
            accountStatus: "active",
            emailVerifiedAt: existing.emailVerifiedAt ?? now,
            revision: { increment: 1 },
          },
        })
      : await tx.user.create({
          data: {
            name,
            normalisedEmail: email,
            accountStatus: "active",
            systemRole: "technical_administrator",
            emailVerifiedAt: now,
          },
        });

    await tx.userCredential.upsert({
      where: { userId: user.id },
      create: { userId: user.id, passwordHash, passwordUpdatedAt: now },
      update: { passwordHash, passwordUpdatedAt: now },
    });

    return user;
  });

  console.log(`Seeded technical_administrator: ${admin.normalisedEmail} (${admin.id})`);
} finally {
  await prisma.$disconnect();
}