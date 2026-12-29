ALTER TABLE "members" ADD COLUMN "username" text;--> statement-breakpoint
CREATE UNIQUE INDEX "members_username_uq" ON "members" USING btree ("username");