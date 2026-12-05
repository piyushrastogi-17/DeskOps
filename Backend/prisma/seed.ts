import bcrypt from "bcryptjs";
import {
  PrismaClient,
  TicketPriority,
  TicketStatus,
  UserRole,
} from "@prisma/client";
import crypto from "node:crypto";

const prisma = new PrismaClient();

const SAMPLE_ORG_NAME = "Haldora Suites Pvt Ltd (Sample)";
const SAMPLE_PASSWORD = "DeskOpsSample123!";

async function main() {
  const passwordHash = await bcrypt.hash(SAMPLE_PASSWORD, 12);

  let org = await prisma.organization.findFirst({
    where: { name: SAMPLE_ORG_NAME },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: { name: SAMPLE_ORG_NAME },
    });
  }

  const upsertUser = async (name: string, email: string, role: UserRole) =>
    prisma.user.upsert({
      where: { organizationId_email: { organizationId: org.id, email } },
      update: { name, role, isActive: true },
      create: {
        organizationId: org.id,
        name,
        email,
        passwordHash,
        role,
      },
    });

  const admin = await upsertUser(
    "Ananya Kulkarni (Sample Admin)",
    "admin@haldora-sample.local",
    UserRole.ORGANIZATION_ADMIN,
  );
  const serviceDesk = await upsertUser(
    "Vikram Deshmukh (Sample Service Desk)",
    "desk@haldora-sample.local",
    UserRole.SERVICE_DESK,
  );
  const techUser = await upsertUser(
    "Rohan Verma (Sample Technician)",
    "tech@haldora-sample.local",
    UserRole.TECHNICIAN,
  );
  const residentUser = await upsertUser(
    "Aarav Sharma (Sample Resident)",
    "resident@haldora-sample.local",
    UserRole.RESIDENT,
  );

  // Properties
  const towerA = await prisma.property.upsert({
    where: {
      organizationId_name: {
        organizationId: org.id,
        name: "Tower A — Koregaon Park",
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      name: "Tower A — Koregaon Park",
      address: "Lane 7, Koregaon Park, Pune 411001",
    },
  });

  const towerB = await prisma.property.upsert({
    where: {
      organizationId_name: {
        organizationId: org.id,
        name: "Tower B — Viman Nagar",
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      name: "Tower B — Viman Nagar",
      address: "Symbiosis Road, Viman Nagar, Pune 411014",
    },
  });

  // Units
  const unitA101 = await prisma.unit.upsert({
    where: {
      organizationId_propertyId_label: {
        organizationId: org.id,
        propertyId: towerA.id,
        label: "A-101",
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      propertyId: towerA.id,
      label: "A-101",
      floor: 1,
    },
  });

  await prisma.unit.upsert({
    where: {
      organizationId_propertyId_label: {
        organizationId: org.id,
        propertyId: towerB.id,
        label: "B-204",
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      propertyId: towerB.id,
      label: "B-204",
      floor: 2,
    },
  });

  // Resident association
  await prisma.resident.upsert({
    where: {
      organizationId_unitId_email: {
        organizationId: org.id,
        unitId: unitA101.id,
        email: residentUser.email,
      },
    },
    update: { userId: residentUser.id },
    create: {
      organizationId: org.id,
      unitId: unitA101.id,
      userId: residentUser.id,
      name: residentUser.name,
      email: residentUser.email,
      phone: "+91-9800000101",
    },
  });

  // Skills & Technician profile
  const skillNames = ["Plumbing", "Electrical", "HVAC"];
  const skills = await Promise.all(
    skillNames.map((name) =>
      prisma.skill.upsert({
        where: { organizationId_name: { organizationId: org.id, name } },
        update: {},
        create: { organizationId: org.id, name },
      }),
    ),
  );

  const techProfile = await prisma.technician.upsert({
    where: { userId: techUser.id },
    update: {},
    create: {
      organizationId: org.id,
      userId: techUser.id,
    },
  });

  await prisma.technicianSkill.createMany({
    data: skills.slice(0, 2).map((s) => ({
      organizationId: org.id,
      technicianId: techProfile.id,
      skillId: s.id,
    })),
    skipDuplicates: true,
  });

  await prisma.technicianProperty.createMany({
    data: [
      {
        organizationId: org.id,
        technicianId: techProfile.id,
        propertyId: towerA.id,
      },
    ],
    skipDuplicates: true,
  });

  // Seed sample tickets if org has none
  const existingTickets = await prisma.ticket.count({
    where: { organizationId: org.id },
  });

  if (existingTickets === 0) {
    const t1 = await prisma.ticket.create({
      data: {
        organizationId: org.id,
        propertyId: towerA.id,
        unitId: unitA101.id,
        createdById: residentUser.id,
        assignedToId: techUser.id,
        replyToken: `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
        title: "Kitchen sink pipe leaking (Sample)",
        description:
          "Water is dripping steadily from the elbow joint beneath the kitchen sink in A-101.",
        status: TicketStatus.IN_PROGRESS,
        priority: TicketPriority.HIGH,
      },
    });

    await prisma.ticketEvent.createMany({
      data: [
        {
          organizationId: org.id,
          ticketId: t1.id,
          actorId: serviceDesk.id,
          eventType: "STATUS_CHANGED",
          previousStatus: TicketStatus.NEW,
          newStatus: TicketStatus.TRIAGED,
        },
        {
          organizationId: org.id,
          ticketId: t1.id,
          actorId: serviceDesk.id,
          eventType: "STATUS_CHANGED",
          previousStatus: TicketStatus.TRIAGED,
          newStatus: TicketStatus.ASSIGNED,
          reasonCode: "TICKET_ASSIGNED",
        },
        {
          organizationId: org.id,
          ticketId: t1.id,
          actorId: techUser.id,
          eventType: "STATUS_CHANGED",
          previousStatus: TicketStatus.ASSIGNED,
          newStatus: TicketStatus.IN_PROGRESS,
        },
      ],
    });

    await prisma.comment.createMany({
      data: [
        {
          organizationId: org.id,
          ticketId: t1.id,
          authorId: serviceDesk.id,
          content: "Technician Rohan has been assigned and will visit today.",
          isInternal: false,
        },
        {
          organizationId: org.id,
          ticketId: t1.id,
          authorId: techUser.id,
          content: "Internal note: bring 15mm PVC washer kit.",
          isInternal: true,
        },
      ],
    });

    await prisma.ticket.create({
      data: {
        organizationId: org.id,
        propertyId: towerA.id,
        unitId: unitA101.id,
        createdById: residentUser.id,
        assignedToId: techUser.id,
        replyToken: `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
        title: "Bedroom AC filter service (Sample)",
        description: "AC airflow is low; filter cleaned and checked.",
        status: TicketStatus.RESOLVED,
        priority: TicketPriority.MEDIUM,
        resolvedAt: new Date(),
        reopenUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
  }

  console.log("DeskOps sample seed complete:");
  console.log(`  Organization ID : ${org.id}`);
  console.log(`  Admin           : ${admin.email} / ${SAMPLE_PASSWORD}`);
  console.log(`  Service Desk    : ${serviceDesk.email} / ${SAMPLE_PASSWORD}`);
  console.log(`  Technician      : ${techUser.email} / ${SAMPLE_PASSWORD}`);
  console.log(`  Resident        : ${residentUser.email} / ${SAMPLE_PASSWORD}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
