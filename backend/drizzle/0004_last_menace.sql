CREATE TYPE "public"."request_status" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TABLE "donation_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"donation_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"status" "request_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "donation_requests_decided" CHECK (("donation_requests"."status" = 'pending') = ("donation_requests"."decided_at" is null))
);
--> statement-breakpoint
ALTER TABLE "donation_requests" ADD CONSTRAINT "donation_requests_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donation_requests" ADD CONSTRAINT "donation_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "donation_requests_one_per_ngo" ON "donation_requests" USING btree ("donation_id","organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "donation_requests_one_approved" ON "donation_requests" USING btree ("donation_id") WHERE "donation_requests"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "donation_requests_org_idx" ON "donation_requests" USING btree ("organization_id","created_at");