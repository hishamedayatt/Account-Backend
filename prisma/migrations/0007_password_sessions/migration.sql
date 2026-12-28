-- Preserve existing accounts' flags. New accounts start with a temporary password.
ALTER TABLE "User"
  ALTER COLUMN "mustChangePassword" SET DEFAULT true,
  ADD COLUMN "passwordVersion" INTEGER NOT NULL DEFAULT 0;
