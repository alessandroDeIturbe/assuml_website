-- V7: indirizzo degli eventi (mappa), motivo del rifiuto delle ricevute P2P.
-- Solo aggiunte: colonne facoltative, nessuna colonna tolta, rinominata o resa obbligatoria.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "address" TEXT;

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN     "rejectReason" TEXT,
ADD COLUMN     "rejectedAt" TIMESTAMP(3);
