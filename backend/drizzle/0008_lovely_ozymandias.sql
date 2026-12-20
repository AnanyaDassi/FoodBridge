ALTER TYPE "public"."assignment_status" ADD VALUE 'accepted' BEFORE 'picked_up';--> statement-breakpoint
DROP INDEX "assignments_one_active_per_volunteer";--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_one_active_per_volunteer" ON "assignments" USING btree ("volunteer_user_id") WHERE "assignments"."status" not in ('delivered', 'declined');