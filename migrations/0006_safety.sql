-- A matching original cannot be republished to a different album by the same host.
ALTER TABLE media ADD COLUMN quarantined INTEGER NOT NULL DEFAULT 0;
CREATE INDEX safety_list ON media(quarantined,id) WHERE quarantined=1;
CREATE TABLE safety_holds (owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,digest TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(owner,digest));
CREATE TRIGGER quarantine_add AFTER INSERT ON safety_holds BEGIN
 UPDATE media SET quarantined=1,edits=edits+1 WHERE owner=NEW.owner AND digest=NEW.digest;
END;
CREATE TRIGGER quarantine_clear AFTER DELETE ON safety_holds BEGIN
 UPDATE media SET quarantined=0,edits=edits+1 WHERE owner=OLD.owner AND digest=OLD.digest;
END;
CREATE TRIGGER quarantine_match AFTER INSERT ON media WHEN EXISTS(SELECT 1 FROM safety_holds WHERE owner=NEW.owner AND digest=NEW.digest) BEGIN
 UPDATE media SET quarantined=1 WHERE id=NEW.id;
END;
CREATE TRIGGER quarantine_feed AFTER UPDATE OF quarantined ON media WHEN NEW.state='ready' AND NEW.quarantined<>OLD.quarantined BEGIN
 UPDATE albums SET feed=feed+1 WHERE id=NEW.album;
END;
CREATE INDEX reported_media ON tickets(media,album);
CREATE INDEX invoiced_at ON payments(at);
CREATE INDEX accounts_created ON user(createdAt);
CREATE INDEX orders_created ON orders(created);
CREATE INDEX storage_sort ON albums(reserved);
CREATE INDEX billing_failures ON orders(failures) WHERE failures>=3;
