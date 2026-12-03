-- AlterEnum
ALTER TYPE "TicketEventType" ADD VALUE 'TICKET_CREATED';

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "createdById" TEXT;

-- CreateIndex
CREATE INDEX "Ticket_organizationId_createdById_idx" ON "Ticket"("organizationId", "createdById");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketEvent" ADD CONSTRAINT "TicketEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

