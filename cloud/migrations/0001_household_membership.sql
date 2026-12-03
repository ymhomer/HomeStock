CREATE TABLE identities (
    id TEXT PRIMARY KEY NOT NULL,
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE (issuer, subject)
) STRICT;

CREATE TABLE households (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    owner_id TEXT NOT NULL REFERENCES identities(id),
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

CREATE INDEX households_owner_idx ON households (owner_id);

-- Each household has one owner through households.owner_id.
CREATE TABLE household_members (
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    identity_id TEXT NOT NULL REFERENCES identities(id),
    role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
    joined_at INTEGER NOT NULL DEFAULT (unixepoch()),
    PRIMARY KEY (household_id, identity_id)
) STRICT;

CREATE INDEX household_members_identity_idx ON household_members (identity_id, household_id);
