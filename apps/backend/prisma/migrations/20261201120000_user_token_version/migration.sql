-- Oturum iptali: JWT tv claim ile eşleşen sürüm
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;
