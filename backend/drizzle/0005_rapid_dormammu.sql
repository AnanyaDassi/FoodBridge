CREATE TYPE "public"."assignment_status" AS ENUM('assigned', 'picked_up', 'delivered', 'declined');--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"donation_id" uuid NOT NULL,
	"volunteer_user_id" uuid NOT NULL,
	"status" "assignment_status" DEFAULT 'assigned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"picked_up_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"declined_at" timestamp with time zone,
	CONSTRAINT "assignments_declined" CHECK (("assignments"."status" = 'declined') = ("assignments"."declined_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ADD COLUMN "available" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_volunteer_user_id_users_id_fk" FOREIGN KEY ("volunteer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_one_per_volunteer_and_donation" ON "assignments" USING btree ("donation_id","volunteer_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_one_live_per_donation" ON "assignments" USING btree ("donation_id") WHERE "assignments"."status" <> 'declined';--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_one_active_per_volunteer" ON "assignments" USING btree ("volunteer_user_id") WHERE "assignments"."status" in ('assigned', 'picked_up');