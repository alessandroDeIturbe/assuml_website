-- Expand: compatibile con il codice precedente (nessuna colonna rimossa).
ALTER TABLE "Purchase" ALTER COLUMN "purchaseStatus" SET DEFAULT 'PENDING_RECEIPT';
ALTER TABLE "Note" ADD COLUMN "fileEtag" TEXT;
