ALTER TABLE sponsorships ADD COLUMN funding TEXT CHECK (funding IN ('share', 'full'));
--> statement-breakpoint

CREATE TABLE sponsorship_item_totals (
  pet_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  raised INTEGER NOT NULL CHECK (raised > 0),
  PRIMARY KEY (pet_id, item_id)
) WITHOUT ROWID;
--> statement-breakpoint

INSERT INTO sponsorship_item_totals (pet_id, item_id, raised)
SELECT pet_id, item_id, SUM(amount + extra_amount)
FROM sponsorships GROUP BY pet_id, item_id;
--> statement-breakpoint

CREATE TRIGGER sponsorship_totals_after_insert
AFTER INSERT ON sponsorships
BEGIN
  INSERT INTO sponsorship_item_totals (pet_id, item_id, raised)
  VALUES (NEW.pet_id, NEW.item_id, NEW.amount + NEW.extra_amount)
  ON CONFLICT(pet_id, item_id) DO UPDATE SET raised = raised + excluded.raised;
END;
