-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REFERRED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "referral_requests" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "alumni_id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "company" TEXT NOT NULL,
    "role_title" TEXT NOT NULL,
    "job_url" TEXT,
    "message" TEXT NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "response_note" TEXT,
    "responded_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referral_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "referral_requests_alumni_id_status_created_at_idx" ON "referral_requests"("alumni_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "referral_requests_student_id_created_at_idx" ON "referral_requests"("student_id", "created_at");

-- CreateIndex
CREATE INDEX "referral_requests_resume_id_idx" ON "referral_requests"("resume_id");

-- AddForeignKey
ALTER TABLE "referral_requests" ADD CONSTRAINT "referral_requests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_requests" ADD CONSTRAINT "referral_requests_alumni_id_fkey" FOREIGN KEY ("alumni_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_requests" ADD CONSTRAINT "referral_requests_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one open (PENDING or ACCEPTED) request per student and alumnus.
CREATE UNIQUE INDEX "referral_requests_one_open_per_pair"
  ON "referral_requests" ("student_id", "alumni_id")
  WHERE "status" IN ('PENDING', 'ACCEPTED');
