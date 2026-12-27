-- Financial records never contain card details, email addresses, receipt URLs or webhook bodies.
CREATE TABLE controls (id INTEGER PRIMARY KEY CHECK(id=1),registration INTEGER NOT NULL DEFAULT 1,uploads INTEGER NOT NULL DEFAULT 1,sharing INTEGER NOT NULL DEFAULT 1,checkout INTEGER NOT NULL DEFAULT 1,revision INTEGER NOT NULL DEFAULT 0);
INSERT INTO controls(id) VALUES(1);
ALTER TABLE user ADD COLUMN restricted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE albums ADD COLUMN restricted INTEGER NOT NULL DEFAULT 0;
CREATE TABLE audit (seq INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,actor TEXT,action TEXT NOT NULL,target TEXT,reason TEXT);
CREATE INDEX audit_age ON audit(at);
CREATE INDEX audit_actor ON audit(actor,seq);
CREATE TABLE tickets (id TEXT PRIMARY KEY,owner TEXT REFERENCES user(id) ON DELETE CASCADE,secret TEXT UNIQUE,category TEXT NOT NULL,album TEXT,media TEXT,status TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,version INTEGER NOT NULL DEFAULT 1,CHECK(owner IS NOT NULL OR secret IS NOT NULL));
CREATE INDEX ticket_time ON tickets(updated);
CREATE INDEX ticket_owner ON tickets(owner,updated);
CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT,ticket TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,staff INTEGER NOT NULL,body TEXT NOT NULL,at INTEGER NOT NULL);
CREATE INDEX ticket_messages ON messages(ticket,id);
CREATE TABLE challenge (token TEXT PRIMARY KEY,expires INTEGER NOT NULL);
CREATE INDEX challenge_ttl ON challenge(expires);
CREATE TABLE customers (owner TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,customer TEXT UNIQUE NOT NULL);
CREATE TABLE orders (
 id TEXT PRIMARY KEY,owner TEXT REFERENCES user(id) ON DELETE SET NULL,sku TEXT NOT NULL,album TEXT,created INTEGER NOT NULL,checkout TEXT UNIQUE,subscription TEXT UNIQUE,
 status TEXT NOT NULL DEFAULT 'opening',active INTEGER NOT NULL DEFAULT 0,closed INTEGER NOT NULL DEFAULT 0,until INTEGER NOT NULL DEFAULT 0,cancel INTEGER NOT NULL DEFAULT 0,
 checked INTEGER NOT NULL DEFAULT 0,lease INTEGER NOT NULL DEFAULT 0,failures INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX order_active ON orders(owner) WHERE closed=0;
CREATE INDEX order_recheck ON orders(closed,checked);
CREATE INDEX order_member ON orders(owner,created);
CREATE TABLE payments (id TEXT PRIMARY KEY,orderId TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,at INTEGER NOT NULL,amount INTEGER NOT NULL,refunded INTEGER NOT NULL,dispute TEXT,status TEXT NOT NULL,invoice TEXT);
CREATE INDEX payments_order ON payments(orderId,at);
CREATE TABLE deliveries (id TEXT PRIMARY KEY,kind TEXT NOT NULL,at INTEGER NOT NULL);
CREATE INDEX deliveries_age ON deliveries(at);
CREATE TABLE incidents (kind TEXT NOT NULL,window INTEGER NOT NULL,total INTEGER NOT NULL,PRIMARY KEY(kind,window));
CREATE INDEX incident_age ON incidents(window);
CREATE TRIGGER order_revision AFTER UPDATE OF sku,active,until,status,closed,cancel ON orders
 WHEN OLD.sku<>NEW.sku OR OLD.active<>NEW.active OR OLD.until<>NEW.until OR OLD.status<>NEW.status OR OLD.closed<>NEW.closed OR OLD.cancel<>NEW.cancel BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER account_safety AFTER UPDATE OF restricted ON user WHEN NEW.restricted<>OLD.restricted BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.id;
 UPDATE albums SET epoch=lower(hex(randomblob(16))) WHERE owner=NEW.id;
END;
CREATE TRIGGER registration_control BEFORE INSERT ON user WHEN (SELECT registration FROM controls WHERE id=1)=0 BEGIN
 SELECT RAISE(ABORT,'unavailable');
END;
-- Reserve the maximum portal tier while a subscription is open, including during Checkout.
-- Only one order can be open per owner. Free accounts cannot spend a paid reservation.
CREATE VIEW commitments AS SELECT o.owner,MAX(0,(CASE WHEN o.sku='event' THEN 3000000000 ELSE 5000000000 END)-u.reserved) AS bytes FROM orders o JOIN user u ON o.owner=u.id WHERE o.closed=0;
CREATE TRIGGER sales_admission BEFORE INSERT ON orders BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM controls WHERE checkout=1 AND uploads=1 AND sharing=1)
 OR NOT EXISTS(SELECT 1 FROM user WHERE id=NEW.owner AND restricted=0)
 OR (NEW.sku='event' AND NOT EXISTS(SELECT 1 FROM albums WHERE id=NEW.album AND owner=NEW.owner AND trashedAt IS NULL AND restricted=0 AND sampleRef IS NULL)) THEN RAISE(ABORT,'unavailable') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM capacity WHERE originals+MAX(0,previews-1000000000)+COALESCE((SELECT SUM(bytes) FROM commitments),0)+(CASE WHEN NEW.sku='event' THEN 3000000000 ELSE 5000000000 END)-(SELECT reserved FROM user WHERE id=NEW.owner)>8000000000) THEN RAISE(ABORT,'capacity_limit') END;
END;
CREATE VIEW current_plans AS SELECT owner,sku,album,until,
 CASE WHEN sku LIKE 'studio%' THEN 5000000000 WHEN sku='event' THEN 3000000000 ELSE 4000000000 END AS total,
 CASE WHEN sku LIKE 'studio%' THEN 3000000000 ELSE 2000000000 END AS book
 FROM orders WHERE closed=0 AND active=1 AND until>unixepoch()*1000;
-- Merge the old mirror check so trigger execution order can never count a reservation twice.
DROP TRIGGER mirror_budget;
DROP TRIGGER reserve_media;
CREATE TRIGGER reserve_media BEFORE INSERT ON media BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM albums a JOIN user u ON a.owner=u.id WHERE a.id=NEW.album AND a.owner=NEW.owner AND a.trashedAt IS NULL AND a.restricted=0 AND u.restricted=0 AND
 (NEW.epoch IS NULL OR (a.uploadsPaused=0 AND a.epoch=NEW.epoch AND (SELECT sharing FROM controls)=1))) OR (SELECT uploads FROM controls)=0 THEN RAISE(ABORT,'unavailable') END;
 SELECT CASE WHEN (SELECT reserved FROM albums WHERE id=NEW.album)+NEW.size>COALESCE((SELECT book FROM current_plans WHERE owner=NEW.owner AND (album IS NULL OR album=NEW.album)),1000000000) THEN RAISE(ABORT,'album_limit') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM user WHERE id=NEW.owner AND (reserved+NEW.size>COALESCE((SELECT total FROM current_plans WHERE owner=NEW.owner),2000000000) OR fileCount>=10000)) THEN RAISE(ABORT,'account_limit') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM capacity WHERE originals+NEW.size+COALESCE((SELECT SUM(bytes) FROM commitments WHERE owner<>NEW.owner),0)>8000000000 OR previews+NEW.previewSize+NEW.playback+NEW.movieSize>4000000000
 OR originals+previews+NEW.size+NEW.previewSize+NEW.playback+NEW.movieSize+COALESCE((SELECT SUM(CASE WHEN owner=NEW.owner THEN MAX(0,bytes-NEW.size) ELSE bytes END) FROM commitments),0)>9000000000)
 THEN RAISE(ABORT,'capacity_limit') END;
 UPDATE capacity SET originals=originals+NEW.size,previews=previews+NEW.previewSize+NEW.playback+NEW.movieSize WHERE id=1;
 UPDATE user SET reserved=reserved+NEW.size,fileCount=fileCount+1 WHERE id=NEW.owner;
 UPDATE albums SET reserved=reserved+NEW.size WHERE id=NEW.album;
END;
CREATE TRIGGER reserve_derivatives BEFORE UPDATE OF previewSize,movieSize ON media WHEN NEW.previewSize+NEW.movieSize>OLD.previewSize+OLD.movieSize BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM capacity WHERE originals+previews+NEW.previewSize-OLD.previewSize+NEW.movieSize-OLD.movieSize+COALESCE((SELECT SUM(bytes) FROM commitments),0)>9000000000) THEN RAISE(ABORT,'capacity_limit') END;
END;
CREATE TRIGGER publication_control BEFORE UPDATE OF state ON media WHEN NEW.state='ready' AND OLD.state='pending' BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM albums a JOIN user u ON a.owner=u.id JOIN controls c ON c.id=1 WHERE a.id=NEW.album AND a.restricted=0 AND u.restricted=0 AND c.uploads=1 AND (NEW.epoch IS NULL OR c.sharing=1)) THEN RAISE(ABORT,'unavailable') END;
END;
CREATE TRIGGER protect_event BEFORE DELETE ON albums WHEN EXISTS(SELECT 1 FROM orders WHERE closed=0 AND album=OLD.id AND (active=0 OR until>unixepoch()*1000)) BEGIN
 SELECT RAISE(ABORT,'event_locked');
END;
CREATE TRIGGER ensure_owner BEFORE DELETE ON user WHEN EXISTS(SELECT 1 FROM orders WHERE owner=OLD.id AND closed=0 AND (sku<>'event' OR status IN ('opening','open','processing'))) BEGIN
 SELECT RAISE(ABORT,'billing_open');
END;
CREATE TRIGGER session_created AFTER INSERT ON session BEGIN
 INSERT INTO audit(at,actor,action) VALUES(NEW.createdAt,NEW.userId,'access.signed_in');
END;
CREATE TRIGGER key_created AFTER INSERT ON passkey BEGIN
 INSERT INTO audit(at,actor,action) VALUES(NEW.createdAt,NEW.userId,'access.key_added');
END;
CREATE TABLE staff (owner TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('admin','finance','support','safety')),since INTEGER NOT NULL);
CREATE TRIGGER staff_access AFTER INSERT ON staff BEGIN
 UPDATE user SET recovery=NULL,revision=revision+1 WHERE id=NEW.owner;
 DELETE FROM session WHERE userId=NEW.owner AND createdAt<=NEW.since;
 INSERT INTO audit(at,actor,action,target,reason) VALUES(unixepoch()*1000,NULL,'role.grant',NEW.owner,NEW.role);
END;
CREATE TRIGGER staff_changes BEFORE UPDATE ON staff BEGIN
 SELECT RAISE(ABORT,'staff_protected');
END;
CREATE TRIGGER staff_revoke AFTER DELETE ON staff BEGIN
 DELETE FROM session WHERE userId=OLD.owner;
 INSERT INTO audit(at,actor,action,target,reason) VALUES(unixepoch()*1000,NULL,'role.revoke',OLD.owner,OLD.role);
END;
CREATE TRIGGER staff_no_recovery BEFORE UPDATE OF recovery ON user WHEN NEW.recovery IS NOT NULL AND EXISTS(SELECT 1 FROM staff WHERE owner=NEW.id) BEGIN
 SELECT RAISE(ABORT,'staff_protected');
END;
CREATE TRIGGER keep_staff BEFORE DELETE ON user WHEN EXISTS(SELECT 1 FROM staff WHERE owner=OLD.id) BEGIN
 SELECT RAISE(ABORT,'staff_protected');
END;
