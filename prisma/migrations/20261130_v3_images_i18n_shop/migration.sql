-- V3: foto, testi inglesi facoltativi, catalogo dello shop.
-- Solo aggiunte: nessuna colonna tolta, rinominata o resa obbligatoria su righe esistenti. Le colonne array hanno un default.
ALTER TABLE "Event" ADD COLUMN "title_en" TEXT, ADD COLUMN "tipo_en" TEXT, ADD COLUMN "description_en" TEXT, ADD COLUMN "images" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Convention" ADD COLUMN "title_en" TEXT, ADD COLUMN "subtitle_en" TEXT, ADD COLUMN "images" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Announcement" ADD COLUMN "title_en" TEXT, ADD COLUMN "body_en" TEXT;
ALTER TABLE "GuidaSection" ADD COLUMN "titolo_en" TEXT, ADD COLUMN "corpo_en" TEXT, ADD COLUMN "images" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "CommitteeMember" ADD COLUMN "role_en" TEXT, ADD COLUMN "photoKey" TEXT;

CREATE TABLE "ShopItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_en" TEXT,
    "description" TEXT,
    "description_en" TEXT,
    "priceCents" INTEGER NOT NULL,
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "orderUrl" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "soldOut" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopItem_pkey" PRIMARY KEY ("id")
);
