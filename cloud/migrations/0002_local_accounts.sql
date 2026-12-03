CREATE TABLE local_accounts (
    identity_id TEXT PRIMARY KEY NOT NULL REFERENCES identities(id) ON DELETE CASCADE,
    login_id TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_iterations INTEGER NOT NULL CHECK (password_iterations >= 600000),
    recovery_hash TEXT NOT NULL,
    generation INTEGER NOT NULL DEFAULT 1
) STRICT;

CREATE TABLE account_sessions (
    token_hash TEXT PRIMARY KEY NOT NULL,
    identity_id TEXT NOT NULL REFERENCES local_accounts(identity_id) ON DELETE CASCADE,
    generation INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX account_sessions_expiry_idx ON account_sessions (expires_at);

CREATE TABLE auth_limits (
    key TEXT PRIMARY KEY NOT NULL,
    window_start INTEGER NOT NULL,
    attempts INTEGER NOT NULL
) STRICT;

CREATE INDEX auth_limits_window_idx ON auth_limits (window_start);
