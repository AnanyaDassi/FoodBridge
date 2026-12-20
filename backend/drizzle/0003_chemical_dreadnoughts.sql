CREATE TYPE "public"."vehicle_type" AS ENUM('walking', 'bike', 'car', 'van');--> statement-breakpoint
CREATE TABLE "volunteer_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"area" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"vehicle" "vehicle_type" NOT NULL,
	"id_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "volunteer_profiles_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "volunteer_profiles_phone_length" CHECK (char_length("volunteer_profiles"."phone") between 1 and 30),
	CONSTRAINT "volunteer_profiles_area_length" CHECK (char_length("volunteer_profiles"."area") between 1 and 100),
	CONSTRAINT "volunteer_profiles_lat_range" CHECK ("volunteer_profiles"."lat" between -90 and 90),
	CONSTRAINT "volunteer_profiles_lng_range" CHECK ("volunteer_profiles"."lng" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "volunteer_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;