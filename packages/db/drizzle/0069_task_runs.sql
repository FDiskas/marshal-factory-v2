CREATE TABLE "task_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"task" text NOT NULL,
	"args" jsonb NOT NULL,
	"idempotency_key" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"worker" text,
	"lease_until" timestamp with time zone,
	"result" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "task_runs_status" CHECK ("task_runs"."status" in ('pending', 'running', 'succeeded', 'failed', 'canceled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "task_runs_idempotency_key" ON "task_runs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "task_runs_due" ON "task_runs" USING btree ("status","available_at");--> statement-breakpoint
CREATE INDEX "task_runs_finished_at" ON "task_runs" USING btree ("finished_at");