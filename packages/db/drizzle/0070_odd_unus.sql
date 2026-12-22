ALTER TABLE "settings" ADD COLUMN "docker_prune_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "archive_after_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "retention_days" integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_archive_after_days" CHECK ("settings"."archive_after_days" > 0);--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_retention_days" CHECK ("settings"."retention_days" > 0);