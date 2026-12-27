-- Replace overlapping resize checks. Evaluate the net change and paid commitments once,
-- independently of SQLite's order for triggers on the same update.
DROP TRIGGER movie_resize;
DROP TRIGGER preview_resize;
DROP TRIGGER reserve_derivatives;
CREATE TRIGGER resize_derivatives BEFORE UPDATE OF previewSize,movieSize,playback ON media
WHEN NEW.previewSize+NEW.movieSize+NEW.playback<>OLD.previewSize+OLD.movieSize+OLD.playback BEGIN
 SELECT CASE WHEN NEW.previewSize+NEW.movieSize+NEW.playback>OLD.previewSize+OLD.movieSize+OLD.playback AND
 EXISTS(SELECT 1 FROM capacity WHERE
 previews+NEW.previewSize+NEW.movieSize+NEW.playback-OLD.previewSize-OLD.movieSize-OLD.playback>4000000000
 OR originals+previews+NEW.previewSize+NEW.movieSize+NEW.playback-OLD.previewSize-OLD.movieSize-OLD.playback
    +COALESCE((SELECT SUM(bytes) FROM commitments),0)>9000000000)
 THEN RAISE(ABORT,'capacity_limit') END;
 UPDATE capacity SET previews=previews+NEW.previewSize+NEW.movieSize+NEW.playback-OLD.previewSize-OLD.movieSize-OLD.playback WHERE id=1;
END;
