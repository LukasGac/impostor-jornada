CREATE TABLE rooms (code TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX rooms_expiration ON rooms(expires);
