ALTER TABLE "auth_session" ADD COLUMN "patio_sid" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "patio_sub" text;--> statement-breakpoint
CREATE INDEX "auth_session_patio_idx" ON "auth_session" USING btree ("patio_sid");--> statement-breakpoint
CREATE UNIQUE INDEX "members_patio_uq" ON "members" USING btree ("patio_sub");