-- Anonymous counters only. No account, session, IP, invitation, text or URL columns.
CREATE TABLE outreach (
  stamp INTEGER NOT NULL,
  page TEXT NOT NULL,
  action TEXT NOT NULL,
  source TEXT NOT NULL,
  edition INTEGER NOT NULL CHECK (edition BETWEEN 0 AND 30),
  total INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (stamp,page,action,source,edition)
) WITHOUT ROWID;
CREATE TABLE outreach_budget (
  stamp INTEGER PRIMARY KEY,
  used INTEGER NOT NULL CHECK (used BETWEEN 1 AND 4000)
);
CREATE TRIGGER outreach_cap BEFORE INSERT ON outreach BEGIN
  SELECT CASE WHEN COALESCE((SELECT used FROM outreach_budget WHERE stamp=NEW.stamp),0)>=4000 THEN RAISE(IGNORE) END;
  INSERT INTO outreach_budget(stamp,used) VALUES(NEW.stamp,1)
    ON CONFLICT(stamp) DO UPDATE SET used=used+1;
END;
