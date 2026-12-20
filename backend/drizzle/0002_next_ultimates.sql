CREATE TYPE "public"."application_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"phone" text NOT NULL,
	"registration_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_owner_user_id_unique" UNIQUE("owner_user_id"),
	CONSTRAINT "organizations_name_length" CHECK (char_length("organizations"."name") between 1 and 150),
	CONSTRAINT "organizations_lat_range" CHECK ("organizations"."lat" between -90 and 90),
	CONSTRAINT "organizations_lng_range" CHECK ("organizations"."lng" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "role_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "role" NOT NULL,
	"status" "application_status" DEFAULT 'pending' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_applications_role" CHECK ("role_applications"."role" in ('ngo', 'volunteer')),
	CONSTRAINT "role_applications_reviewed" CHECK (("role_applications"."status" = 'pending') = ("role_applications"."reviewed_at" is null)),
	CONSTRAINT "role_applications_reject_reason" CHECK ("role_applications"."status" <> 'rejected' or "role_applications"."rejection_reason" is not null)
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_applications" ADD CONSTRAINT "role_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_applications" ADD CONSTRAINT "role_applications_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "role_applications_one_pending" ON "role_applications" USING btree ("user_id","role") WHERE "role_applications"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "role_applications_status_idx" ON "role_applications" USING btree ("status","created_at");