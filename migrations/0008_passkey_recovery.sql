-- Preserve the old keys and one-time code until Better Auth actually persists
-- the replacement. Concurrent registrations can stage independent claims, but
-- only the first matching credential may consume the current recovery digest.
CREATE TABLE key_intents (
 credential TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
 digest TEXT, signedSession TEXT, expires INTEGER NOT NULL,
 CHECK((digest IS NULL)<>(signedSession IS NULL))
);
CREATE INDEX intent_cleanup ON key_intents(expires);
CREATE INDEX intent_owner ON key_intents(owner);
CREATE INDEX tickets_cursor ON tickets(owner,updated,id);
CREATE TRIGGER verify_key_intent BEFORE INSERT ON passkey
 WHEN EXISTS(SELECT 1 FROM key_intents WHERE credential=NEW.credentialID)
 OR EXISTS(SELECT 1 FROM passkey WHERE userId=NEW.userId) BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM key_intents i JOIN user u ON u.id=i.owner
  WHERE i.credential=NEW.credentialID AND i.owner=NEW.userId AND i.expires>unixepoch()*1000
  AND ((i.digest=u.recovery AND NOT EXISTS(SELECT 1 FROM staff WHERE owner=u.id)) OR
       EXISTS(SELECT 1 FROM session WHERE id=i.signedSession AND userId=u.id
       AND createdAt>unixepoch()*1000-900000 AND expiresAt>unixepoch()*1000))
 ) THEN RAISE(ABORT,'expired_key_change') END;
END;
CREATE TRIGGER confirm_key_intent AFTER INSERT ON passkey
 WHEN EXISTS(SELECT 1 FROM key_intents WHERE credential=NEW.credentialID) BEGIN
 DELETE FROM session WHERE userId=NEW.userId AND EXISTS(SELECT 1 FROM key_intents WHERE credential=NEW.credentialID AND digest IS NOT NULL);
 DELETE FROM passkey WHERE userId=NEW.userId AND credentialID<>NEW.credentialID AND EXISTS(SELECT 1 FROM key_intents WHERE credential=NEW.credentialID AND digest IS NOT NULL);
 UPDATE user SET recovery=NULL,revision=revision+1 WHERE id=NEW.userId AND recovery=(SELECT digest FROM key_intents WHERE credential=NEW.credentialID);
 INSERT INTO audit(at,actor,action) SELECT NEW.createdAt,NEW.userId,'access.recovered' FROM key_intents WHERE credential=NEW.credentialID AND digest IS NOT NULL;
 DELETE FROM key_intents WHERE credential=NEW.credentialID;
END;

-- A personal history uses action names and times only, within the standard
-- audit retention period. These events commit with the underlying changes.
CREATE TRIGGER audit_new_passkey AFTER INSERT ON passkey BEGIN
 INSERT INTO audit(at,actor,action) VALUES(NEW.createdAt,NEW.userId,'passkey.added');
END;
CREATE TRIGGER audit_new_session AFTER INSERT ON session BEGIN
 INSERT INTO audit(at,actor,action) VALUES(NEW.createdAt,NEW.userId,'session.started');
END;
CREATE TRIGGER audit_invite_reset AFTER UPDATE OF epoch ON albums WHEN NEW.epoch<>OLD.epoch BEGIN
 INSERT INTO audit(at,actor,action) VALUES(unixepoch()*1000,NEW.owner,'invitations.invalidated');
END;
