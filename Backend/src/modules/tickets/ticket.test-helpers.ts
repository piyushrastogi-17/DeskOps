import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import prisma from "../../config/database";
import { env } from "../../config/env";

export type TestUser = { id: string; name: string; role: UserRole; token: string };

/** Creates an organisation with one signed-in user per role, plus spares. */
export async function createTestOrganization() {
  const organization = await prisma.organization.create({
    data: { name: `Test Org ${crypto.randomUUID()}` },
  });

  async function addUser(name: string, role: UserRole): Promise<TestUser> {
    const user = await prisma.user.create({
      data: {
        organizationId: organization.id,
        name,
        email: `${crypto.randomUUID()}@example.com`,
        passwordHash: "test-only-hash",
        role,
      },
    });

    const token = jwt.sign(
      { organizationId: organization.id, role },
      env.JWT_ACCESS_SECRET,
      { subject: user.id, expiresIn: "15m" },
    );

    return { id: user.id, name, role, token };
  }

  return {
    id: organization.id,
    admin: await addUser("Admin", UserRole.ORGANIZATION_ADMIN),
    staff: await addUser("Staff", UserRole.SERVICE_DESK),
    technician: await addUser("Technician", UserRole.TECHNICIAN),
    otherTechnician: await addUser("Other Technician", UserRole.TECHNICIAN),
    resident: await addUser("Resident", UserRole.RESIDENT),
    otherResident: await addUser("Other Resident", UserRole.RESIDENT),
  };
}

export type TestOrganization = Awaited<ReturnType<typeof createTestOrganization>>;

export async function deleteTestOrganization(organizationId: string) {
  await prisma.ticketEvent.deleteMany({ where: { organizationId } });
  await prisma.ticket.deleteMany({ where: { organizationId } });
  await prisma.refreshToken.deleteMany({ where: { organizationId } });
  await prisma.user.deleteMany({ where: { organizationId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
}
