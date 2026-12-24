/**
 * Client Department seed — idempotent setup for the Private Client Department.
 *
 * Seeds (spec §6):
 *  - 7 requirement categories
 *  - Societies: Etihad Town (Phases 1–4), Royal Enclave 1, Royal Enclave 2,
 *    Premier Enclave
 *  - Etihad Town Phase 1 blocks: residential A–G, commercial A/C/E/J
 *    (other phases intentionally start empty)
 *  - The FIRST department administrator, when no ADMIN exists yet.
 *
 * Security: never hard-codes passwords. If --password is omitted, a random
 * 12-char password is generated and printed ONCE to stdout. The account
 * always starts with mustChangePassword=true, so the admin must pick a real
 * password at first login.
 *
 * Usage:
 *   env -u DATABASE_URL -u DIRECT_URL bun .zscripts/seed-client-dept.ts \
 *     [--login admin] [--name "Department Admin"] [--password 'S3cret!x']
 */
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";

const db = new PrismaClient();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function randomPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(12);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("") + "!";
}

const CATEGORIES = [
  { name: "Residential Plots", slug: "residential-plots", sortOrder: 1 },
  { name: "Commercial Plots", slug: "commercial-plots", sortOrder: 2 },
  { name: "Houses for Sale", slug: "houses-sale", sortOrder: 3 },
  { name: "Houses for Rent", slug: "houses-rent", sortOrder: 4 },
  { name: "Apartments / Flats", slug: "apartments", sortOrder: 5 },
  { name: "Studio Rooms", slug: "studio-rooms", sortOrder: 6 },
  { name: "Commercial Halls", slug: "commercial-halls", sortOrder: 7 },
];

async function main() {
  // ---- categories ----
  for (const c of CATEGORIES) {
    await db.clientCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, sortOrder: c.sortOrder },
      create: c,
    });
  }
  console.log(`categories seeded: ${CATEGORIES.length}`);

  // ---- societies ----
  const etihad = await db.society.upsert({
    where: { name: "Etihad Town" },
    update: {},
    create: { name: "Etihad Town", marlaSqft: 225 },
  });
  const re1 = await db.society.upsert({
    where: { name: "Royal Enclave 1" },
    update: {},
    create: { name: "Royal Enclave 1", marlaSqft: 225 },
  });
  const re2 = await db.society.upsert({
    where: { name: "Royal Enclave 2" },
    update: {},
    create: { name: "Royal Enclave 2", marlaSqft: 225 },
  });
  const premier = await db.society.upsert({
    where: { name: "Premier Enclave" },
    update: {},
    create: { name: "Premier Enclave", marlaSqft: 225 },
  });
  console.log("societies seeded: Etihad Town, Royal Enclave 1, Royal Enclave 2, Premier Enclave");

  // ---- Etihad Town phases 1–4 ----
  const phaseNames = ["Phase 1", "Phase 2", "Phase 3", "Phase 4"];
  const phases: Record<string, string> = {};
  for (const p of phaseNames) {
    const row = await db.phase.upsert({
      where: { societyId_name: { societyId: etihad.id, name: p } },
      update: {},
      create: { societyId: etihad.id, name: p },
    });
    phases[p] = row.id;
  }
  console.log("Etihad Town phases seeded: Phase 1–4");

  // ---- Phase 1 blocks (residential A–G, commercial A/C/E/J) ----
  const resBlocks = ["Block A", "Block B", "Block C", "Block D", "Block E", "Block F", "Block G"];
  const commBlocks = ["Block A", "Block C", "Block E", "Block J"];
  for (const b of resBlocks) {
    await db.block.upsert({
      where: { phaseId_name_kind: { phaseId: phases["Phase 1"], name: b, kind: "RESIDENTIAL" } },
      update: {},
      create: { phaseId: phases["Phase 1"], name: b, kind: "RESIDENTIAL" },
    });
  }
  for (const b of commBlocks) {
    await db.block.upsert({
      where: { phaseId_name_kind: { phaseId: phases["Phase 1"], name: b, kind: "COMMERCIAL" } },
      update: {},
      create: { phaseId: phases["Phase 1"], name: b, kind: "COMMERCIAL" },
    });
  }
  console.log("Phase 1 blocks seeded: residential A–G, commercial A/C/E/J");

  // ---- first department administrator (only when none exists) ----
  const existingAdmin = await db.staffUser.findFirst({ where: { role: "ADMIN" } });
  if (existingAdmin) {
    console.log(`admin exists: ${existingAdmin.loginId} — skipping admin creation`);
  } else {
    const arg = (k: string) => {
      const i = process.argv.indexOf(k);
      return i > 0 ? process.argv[i + 1] : undefined;
    };
    const login = (arg("--login") || "admin").toLowerCase().trim();
    const name = arg("--name") || "Department Admin";
    const password = arg("--password") || randomPassword();
    const admin = await db.staffUser.create({
      data: {
        name,
        loginId: login,
        passwordHash: hashPassword(password),
        role: "ADMIN",
        mustChangePassword: true,
      },
    });
    console.log("=====================================================");
    console.log("FIRST DEPARTMENT ADMIN CREATED");
    console.log(`  login: ${admin.loginId}`);
    console.log(`  temporary password: ${password}`);
    console.log("  The admin MUST change this password at first login.");
    console.log("  (Stored only as a scrypt hash — never displayed again.)");
    console.log("=====================================================");
  }

  console.log("seed complete");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
