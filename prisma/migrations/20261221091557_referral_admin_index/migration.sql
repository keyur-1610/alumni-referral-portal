-- CreateIndex
CREATE INDEX "referral_requests_status_created_at_idx" ON "referral_requests"("status", "created_at");
