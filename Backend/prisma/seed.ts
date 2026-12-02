/**
 * Creates the sample organisation with one login per role. Safe to run again:
 * it resets the sample users and touches nothing else.
 *
 * Usage: SEED_PASSWORD=... npm run db:seed
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient, UserRole } from "@prisma/client";

const prisma = new PrismaClient();

// Fixed so that everyone logs in with the same organisation ID.
const ORGANIZATION_ID = "8f0c1f5e-3a52-4b7e-9d1c-6a2f4e7b9c01";

const users = [
  { name: "Sample Admin", email: "admin@sample.haldora.test", role: UserRole.ORGANIZATION_ADMIN },
  { name: "Sample Staff", email: "staff@sample.haldora.test", role: UserRole.SERVICE_DESK },
  { name: "Sample Technician", email: "technician@sample.haldora.test", role: UserRole.TECHNICIAN },
  { name: "Sample Resident", email: "resident@sample.haldora.test", role: UserRole.RESIDENT },
];

async function main() {
  const password = process.env.SEED_PASSWORD;

  if (!password || password.length < 8) {
    throw new Error("Set SEED_PASSWORD to at least 8 characters.");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.organization.upsert({
    where: { id: ORGANIZATION_ID },
    update: {},
    create: { id: ORGANIZATION_ID, name: "Haldora Suites (sample)" },
  });

  for (const user of users) {
    await prisma.user.upsert({
      where: {
        organizationId_email: {
          organizationId: ORGANIZATION_ID,
          email: user.email,
        },
      },
      update: { name: user.name, role: user.role, isActive: true, passwordHash },
      create: { ...user, organizationId: ORGANIZATION_ID, passwordHash },
    });
  }

  console.log(`Organisation ID: ${ORGANIZATION_ID}`);
  for (const user of users) console.log(`${user.role}: ${user.email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
