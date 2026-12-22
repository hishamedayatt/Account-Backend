-- Run as the schema owner after migrations. The washnah_app role must already exist.
BEGIN;

GRANT USAGE ON SCHEMA public TO washnah_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public."User",
    public."AccountsDocument",
    public."ProcurementProject",
    public."PurchaseOrder",
    public."Shipment",
    public."PortalSetting",
    public."LoginAttempt",
    public."AccountsAuditLog",
    public."ProcurementAuditLog"
TO washnah_app;

COMMIT;
