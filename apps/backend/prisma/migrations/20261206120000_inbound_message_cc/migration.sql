ALTER TABLE "inbound_messages" ADD COLUMN "cc_addresses" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
