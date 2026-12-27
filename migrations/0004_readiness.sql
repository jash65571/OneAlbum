-- Visibility is a property of the published item. Turning review off never
-- releases a previous hold, including after an album is restored from Trash.
ALTER TABLE albums ADD COLUMN review INTEGER NOT NULL DEFAULT 0 CHECK(review IN (0,1));
ALTER TABLE albums ADD COLUMN feed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN held INTEGER NOT NULL DEFAULT 0 CHECK(held IN (0,1));
CREATE INDEX media_visible ON media(album,state,held,trashedAt,id);
CREATE TRIGGER album_feed AFTER UPDATE OF version,cover,uploadsPaused,epoch,host,shape,trashedAt ON albums BEGIN
 UPDATE albums SET feed=feed+1 WHERE id=NEW.id;
END;
CREATE TRIGGER item_feed AFTER UPDATE OF state,trashedAt,playable,failed,held ON media
 WHEN (NEW.state='ready' AND NEW.held=0) OR (OLD.state='ready' AND OLD.held=0) BEGIN
 UPDATE albums SET feed=feed+1 WHERE id=NEW.album;
END;
CREATE TABLE maintenance (
 id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER NOT NULL, completed INTEGER NOT NULL,
 failures INTEGER NOT NULL DEFAULT 0
);
INSERT INTO maintenance(id,checked,completed) VALUES(1,0,0);

-- Optional long renditions reserve space separately so a storage cap can
-- prevent conversion without blocking the original. Legacy clips use playback.
ALTER TABLE media ADD COLUMN movieSize INTEGER NOT NULL DEFAULT 0 CHECK(movieSize>=0 AND movieSize<=67108864 AND (playback=0 OR movieSize=0));
ALTER TABLE media ADD COLUMN movieUpload TEXT;
ALTER TABLE media ADD COLUMN movieParts TEXT NOT NULL DEFAULT '[]';
CREATE TRIGGER movie_resize BEFORE UPDATE OF movieSize ON media WHEN NEW.movieSize!=OLD.movieSize BEGIN
 SELECT CASE WHEN NEW.movieSize>OLD.movieSize AND EXISTS(SELECT 1 FROM capacity WHERE originals+previews+NEW.movieSize-OLD.movieSize>9000000000 OR previews+NEW.movieSize-OLD.movieSize>4000000000) THEN RAISE(ABORT,'capacity_limit') END;
 UPDATE capacity SET previews=previews+NEW.movieSize-OLD.movieSize WHERE id=1;
END;
CREATE TRIGGER movie_release AFTER DELETE ON media WHEN OLD.movieSize>0 BEGIN
 UPDATE capacity SET previews=previews-OLD.movieSize WHERE id=1;
END;

-- A single stuck object can fail hours apart, even with fresh cron pulses.
ALTER TABLE media ADD COLUMN retries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX media_stuck ON media(retries) WHERE retries>=3;
