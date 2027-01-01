CREATE TABLE spaces(
 id TEXT PRIMARY KEY NOT NULL,
 name TEXT NOT NULL UNIQUE COLLATE NOCASE,
 selected TEXT,
 FOREIGN KEY(id,selected) REFERENCES profiles(space,id)
);
CREATE TABLE profiles(
 id TEXT PRIMARY KEY NOT NULL,
 space TEXT NOT NULL REFERENCES spaces(id),
 service TEXT NOT NULL,
 name TEXT NOT NULL COLLATE NOCASE,
 pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN(0,1)),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)),
 UNIQUE(space,id), UNIQUE(space,service,name)
);
PRAGMA user_version=1;
