-- CreateEnum
CREATE TYPE "InterviewType" AS ENUM ('TECHNICAL', 'HR', 'BEHAVIOURAL');

-- CreateEnum
CREATE TYPE "InterviewStatus" AS ENUM ('BOOKED', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- AlterTable
ALTER TABLE "alumni_profiles" ADD COLUMN     "open_to_interviews" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "interview_slots" (
    "id" UUID NOT NULL,
    "alumni_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "meeting_url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "interview_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mock_interviews" (
    "id" UUID NOT NULL,
    "slot_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "alumni_id" UUID NOT NULL,
    "type" "InterviewType" NOT NULL,
    "focus_note" TEXT,
    "status" "InterviewStatus" NOT NULL DEFAULT 'BOOKED',
    "cancelled_by" "Role",
    "cancel_reason" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "rating_communication" INTEGER,
    "rating_problem_solving" INTEGER,
    "rating_technical" INTEGER,
    "feedback_notes" TEXT,
    "marked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mock_interviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interview_slots_alumni_id_starts_at_idx" ON "interview_slots"("alumni_id", "starts_at");

-- CreateIndex
CREATE INDEX "mock_interviews_slot_id_idx" ON "mock_interviews"("slot_id");

-- CreateIndex
CREATE INDEX "mock_interviews_student_id_status_idx" ON "mock_interviews"("student_id", "status");

-- CreateIndex
CREATE INDEX "mock_interviews_alumni_id_status_idx" ON "mock_interviews"("alumni_id", "status");

-- AddForeignKey
ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_alumni_id_fkey" FOREIGN KEY ("alumni_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "interview_slots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_alumni_id_fkey" FOREIGN KEY ("alumni_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one booking per slot that is not cancelled (two students cannot book the same time).
CREATE UNIQUE INDEX "mock_interviews_one_active_per_slot"
  ON "mock_interviews" ("slot_id")
  WHERE "status" <> 'CANCELLED';

ALTER TABLE "interview_slots" ADD CONSTRAINT "interview_slots_ends_after_start"
  CHECK ("ends_at" > "starts_at");

ALTER TABLE "mock_interviews" ADD CONSTRAINT "mock_interviews_ratings_1_to_5"
  CHECK (
    ("rating_communication" IS NULL OR "rating_communication" BETWEEN 1 AND 5) AND
    ("rating_problem_solving" IS NULL OR "rating_problem_solving" BETWEEN 1 AND 5) AND
    ("rating_technical" IS NULL OR "rating_technical" BETWEEN 1 AND 5)
  );
