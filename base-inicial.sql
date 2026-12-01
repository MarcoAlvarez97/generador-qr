-- Base inicial del Generador de QR (PostgreSQL / Neon)
-- Ejecutar UNA SOLA VEZ en el SQL Editor de Neon.
-- Crea la tabla con las mismas reglas de unicidad que siempre:
-- deviceId, deviceKey y link son UNICOS (nunca se repiten).

CREATE TABLE "Qr" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "deviceKey" TEXT NOT NULL,
    "appUrl" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "printCount" INTEGER NOT NULL DEFAULT 0,
    "lastPrintedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "rev" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Qr_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Qr_deviceId_key" ON "Qr"("deviceId");
CREATE UNIQUE INDEX "Qr_deviceKey_key" ON "Qr"("deviceKey");
CREATE UNIQUE INDEX "Qr_link_key" ON "Qr"("link");
