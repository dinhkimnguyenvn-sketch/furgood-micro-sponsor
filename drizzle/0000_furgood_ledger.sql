CREATE TABLE IF NOT EXISTS ledger_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  secret TEXT NOT NULL
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS sponsorships (
  request_id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_title TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 10),
  partial INTEGER NOT NULL CHECK (partial IN (0, 1)),
  method TEXT NOT NULL,
  created_at TEXT NOT NULL,
  client_key TEXT NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS sponsorships_pet ON sponsorships(pet_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sponsorships_rate ON sponsorships(client_key, created_at);
