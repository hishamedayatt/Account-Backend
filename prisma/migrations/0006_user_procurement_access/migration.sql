ALTER TABLE "User" ADD COLUMN "procurementAccess" TEXT NOT NULL DEFAULT 'all';

UPDATE "User"
SET "procurementAccess" = CASE
  WHEN cardinality("procurementProjectIds") > 0 THEN 'selected'
  ELSE 'all'
END;
