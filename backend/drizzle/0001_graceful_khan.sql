CREATE TYPE "public"."donation_status" AS ENUM('available', 'requested', 'approved', 'assigned', 'picked_up', 'delivered', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."food_category" AS ENUM('cooked_meals', 'bakery', 'fruits_vegetables', 'dairy', 'packaged', 'beverages', 'other');--> statement-breakpoint
CREATE TYPE "public"."quantity_unit" AS ENUM('plates', 'kg', 'packs', 'litres', 'items');--> statement-breakpoint
CREATE TABLE "donations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"donor_id" uuid NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"category" "food_category" NOT NULL,
	"quantity" numeric(10, 2) NOT NULL,
	"unit" "quantity_unit" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"pickup_address" text NOT NULL,
	"pickup_lat" double precision NOT NULL,
	"pickup_lng" double precision NOT NULL,
	"status" "donation_status" DEFAULT 'available' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "donations_title_length" CHECK (char_length("donations"."title") between 1 and 100),
	CONSTRAINT "donations_quantity_positive" CHECK ("donations"."quantity" > 0),
	CONSTRAINT "donations_lat_range" CHECK ("donations"."pickup_lat" between -90 and 90),
	CONSTRAINT "donations_lng_range" CHECK ("donations"."pickup_lng" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_donor_id_users_id_fk" FOREIGN KEY ("donor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "donations_donor_idx" ON "donations" USING btree ("donor_id");--> statement-breakpoint
CREATE INDEX "donations_status_expiry_idx" ON "donations" USING btree ("status","expires_at");