-- Better Auth uses millisecond timestamps. No passwords or provider access tokens.
CREATE TABLE user (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, emailVerified INTEGER NOT NULL DEFAULT 0, image TEXT,
 createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0, theme TEXT, grid TEXT, sampleLikes TEXT NOT NULL DEFAULT '[]',
 recovery TEXT UNIQUE, reserved INTEGER NOT NULL DEFAULT 0, fileCount INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE session (
 id TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL, token TEXT UNIQUE NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
 ipAddress TEXT, userAgent TEXT, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX session_user ON session(userId);
CREATE INDEX session_expiry ON session(expiresAt);
CREATE TABLE account (
 id TEXT PRIMARY KEY, accountId TEXT NOT NULL, providerId TEXT NOT NULL, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
 accessToken TEXT, refreshToken TEXT, idToken TEXT, accessTokenExpiresAt INTEGER, refreshTokenExpiresAt INTEGER,
 scope TEXT, password TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
);
CREATE INDEX account_user ON account(userId);
CREATE TABLE verification (
 id TEXT PRIMARY KEY, identifier TEXT NOT NULL UNIQUE, value TEXT NOT NULL, expiresAt INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
);
CREATE INDEX verification_expiry ON verification(expiresAt);
CREATE TABLE passkey (
 id TEXT PRIMARY KEY, name TEXT, publicKey TEXT NOT NULL, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, credentialID TEXT NOT NULL UNIQUE, counter INTEGER NOT NULL,
 deviceType TEXT NOT NULL, backedUp INTEGER NOT NULL, transports TEXT, createdAt INTEGER NOT NULL, aaguid TEXT
);
CREATE INDEX passkey_user ON passkey(userId);
CREATE TABLE limits (id TEXT PRIMARY KEY, requests INTEGER NOT NULL, ends INTEGER NOT NULL);
CREATE INDEX limits_expiry ON limits(ends);
CREATE TABLE capacity (id INTEGER PRIMARY KEY CHECK(id=1), originals INTEGER NOT NULL DEFAULT 0, previews INTEGER NOT NULL DEFAULT 0);
INSERT INTO capacity(id) VALUES(1);
CREATE TABLE circles (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES user(id), name TEXT NOT NULL COLLATE NOCASE, color TEXT,
 version INTEGER NOT NULL DEFAULT 1, legacy TEXT, UNIQUE(owner,legacy), UNIQUE(owner,name)
);
CREATE TABLE albums (
 id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES user(id),name TEXT NOT NULL,date TEXT NOT NULL,type TEXT NOT NULL,
 circle TEXT REFERENCES circles(id) ON DELETE SET NULL,cover TEXT,cloth TEXT,print INTEGER,place TEXT,shape TEXT,host TEXT NOT NULL DEFAULT '',
 uploadsPaused INTEGER NOT NULL DEFAULT 0, trashedAt INTEGER, version INTEGER NOT NULL DEFAULT 1,
 epoch TEXT NOT NULL, reserved INTEGER NOT NULL DEFAULT 0, imported INTEGER NOT NULL DEFAULT 0, sampleRef TEXT, legacy TEXT, UNIQUE(owner,sampleRef), UNIQUE(owner,legacy)
);
CREATE INDEX albums_owner ON albums(owner,date);
CREATE INDEX albums_circle ON albums(circle);
CREATE TABLE media (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES user(id),album TEXT NOT NULL, name TEXT NOT NULL,type TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size>0 AND size<=1000000000), previewSize INTEGER NOT NULL CHECK(previewSize>0 AND previewSize<=2500000),
 by TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('guest','library')), date INTEGER NOT NULL, favorite INTEGER NOT NULL DEFAULT 0,
 trashedAt INTEGER, state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','ready','purge')),
 digest TEXT NOT NULL, upload TEXT, parts TEXT NOT NULL DEFAULT '[]', versionId TEXT, expiry INTEGER NOT NULL, lease INTEGER NOT NULL DEFAULT 0,
 secret TEXT NOT NULL, epoch TEXT, imported TEXT, UNIQUE(owner,album,digest), UNIQUE(owner,imported)
);
CREATE INDEX media_library ON media(owner,state,id);
CREATE INDEX media_album ON media(album,state,id);
CREATE INDEX media_expiry ON media(state,expiry);
CREATE TABLE checks (value INTEGER NOT NULL CONSTRAINT stale CHECK(value=1));
-- All reservations, including failed uploads and uncollected Trash, consume quota.
CREATE TRIGGER cap_albums BEFORE INSERT ON albums WHEN (SELECT count(*) FROM albums WHERE owner=NEW.owner)>=1000 BEGIN
 SELECT RAISE(ABORT,'library_full');
END;
CREATE TRIGGER cap_circles BEFORE INSERT ON circles WHEN (SELECT count(*) FROM circles WHERE owner=NEW.owner)>=500 BEGIN
 SELECT RAISE(ABORT,'library_full');
END;
CREATE TRIGGER reserve_media BEFORE INSERT ON media BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM albums WHERE id=NEW.album AND owner=NEW.owner AND trashedAt IS NULL AND
 (NEW.epoch IS NULL OR (uploadsPaused=0 AND epoch=NEW.epoch))) THEN RAISE(ABORT,'unavailable') END;
 SELECT CASE WHEN (SELECT reserved FROM albums WHERE id=NEW.album)+NEW.size>1000000000 THEN RAISE(ABORT,'album_limit') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM user WHERE id=NEW.owner AND (reserved+NEW.size>2000000000 OR fileCount>=10000)) THEN RAISE(ABORT,'account_limit') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM capacity WHERE originals+NEW.size>8000000000 OR previews+NEW.previewSize>4000000000) THEN RAISE(ABORT,'capacity_limit') END;
 UPDATE capacity SET originals=originals+NEW.size,previews=previews+NEW.previewSize WHERE id=1;
 UPDATE user SET reserved=reserved+NEW.size,fileCount=fileCount+1 WHERE id=NEW.owner;
 UPDATE albums SET reserved=reserved+NEW.size WHERE id=NEW.album;
END;
CREATE TRIGGER release_media AFTER DELETE ON media BEGIN
 UPDATE capacity SET originals=originals-OLD.size,previews=previews-OLD.previewSize WHERE id=1;
 UPDATE user SET reserved=reserved-OLD.size,fileCount=fileCount-1,revision=revision+1 WHERE id=OLD.owner;
 UPDATE albums SET reserved=max(0,reserved-OLD.size) WHERE id=OLD.album;
END;
CREATE TRIGGER publish_media BEFORE UPDATE OF state ON media WHEN NEW.state='ready' BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM albums WHERE id=NEW.album AND owner=NEW.owner AND trashedAt IS NULL AND
 (NEW.epoch IS NULL OR (uploadsPaused=0 AND epoch=NEW.epoch))) THEN RAISE(ABORT,'unavailable') END;
END;
CREATE TRIGGER media_revision AFTER UPDATE OF state,trashedAt,favorite ON media WHEN NEW.state='ready' OR OLD.state='ready' BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER albums_insert AFTER INSERT ON albums BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER albums_update AFTER UPDATE OF version,trashedAt,cover,uploadsPaused,circle,epoch,host,shape ON albums BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER albums_delete AFTER DELETE ON albums BEGIN
 UPDATE user SET revision=revision+1 WHERE id=OLD.owner;
END;
CREATE TRIGGER circles_insert AFTER INSERT ON circles BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER circles_update AFTER UPDATE ON circles BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
CREATE TRIGGER circles_delete AFTER DELETE ON circles BEGIN
 UPDATE user SET revision=revision+1 WHERE id=OLD.owner;
END;
