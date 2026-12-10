-- AlterTable: per-user settings (hints / tutorial mode, preferred survey view, finished tours)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "preferences" JSONB;
