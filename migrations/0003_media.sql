-- Additive so active uploads and previously published media survive a rolling release.
ALTER TABLE media ADD COLUMN info TEXT;
ALTER TABLE media ADD COLUMN mirror TEXT;
ALTER TABLE media ADD COLUMN mirrored INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN mirrorAfter INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN playback INTEGER NOT NULL DEFAULT 0 CHECK(playback BETWEEN 0 AND 8388608);
ALTER TABLE media ADD COLUMN playable INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN failed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE media ADD COLUMN edits INTEGER NOT NULL DEFAULT 0;
CREATE INDEX media_repair ON media(state,mirrored,mirrorAfter);
CREATE INDEX media_dupes ON media(owner,digest);
CREATE TRIGGER mirror_budget BEFORE INSERT ON media BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM capacity WHERE originals+previews+NEW.size+NEW.previewSize+NEW.playback>9000000000 OR previews+NEW.previewSize+NEW.playback>4000000000) THEN RAISE(ABORT,'capacity_limit') END;
 UPDATE capacity SET previews=previews+NEW.playback WHERE id=1;
END;
CREATE TRIGGER mirror_release AFTER DELETE ON media BEGIN
 UPDATE capacity SET previews=previews-OLD.playback WHERE id=1;
END;
CREATE TRIGGER preview_resize BEFORE UPDATE OF previewSize ON media WHEN NEW.previewSize!=OLD.previewSize BEGIN
 SELECT CASE WHEN NEW.previewSize>OLD.previewSize AND EXISTS(SELECT 1 FROM capacity WHERE originals+previews+NEW.previewSize-OLD.previewSize>9000000000 OR previews+NEW.previewSize-OLD.previewSize>4000000000) THEN RAISE(ABORT,'capacity_limit') END;
 UPDATE capacity SET previews=previews+NEW.previewSize-OLD.previewSize WHERE id=1;
END;
CREATE TRIGGER media_edit AFTER UPDATE OF edits,mirrored ON media WHEN NEW.state='ready' BEGIN
 UPDATE user SET revision=revision+1 WHERE id=NEW.owner;
END;
-- Incremental owner sync. A one-revision overlap makes this independent of
-- ordering relative to the existing revision triggers. A purge forces a full
-- snapshot so a removed row can never remain in a client's local selection.
ALTER TABLE media ADD COLUMN touched INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user ADD COLUMN lastRemoval INTEGER NOT NULL DEFAULT 0;
CREATE INDEX media_changes ON media(owner,state,touched);
CREATE TRIGGER media_delta AFTER UPDATE OF state,trashedAt,favorite,edits,mirrored ON media WHEN NEW.state='ready' BEGIN
 UPDATE media SET touched=(SELECT revision+1 FROM user WHERE id=NEW.owner) WHERE id=NEW.id;
END;
CREATE TRIGGER media_removal AFTER UPDATE OF state ON media WHEN OLD.state='ready' AND NEW.state='purge' BEGIN
 UPDATE user SET lastRemoval=revision+1 WHERE id=NEW.owner;
END;
