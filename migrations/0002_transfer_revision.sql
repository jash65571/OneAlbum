-- Keep outstanding reservations in sync on all of the owner's devices.
CREATE TRIGGER media_reserved AFTER INSERT ON media BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER media_abandoned AFTER UPDATE OF state ON media WHEN OLD.state='pending' AND NEW.state='purge' BEGIN
 UPDATE user SET revision=revision+1 WHERE id=OLD.owner;
END;
