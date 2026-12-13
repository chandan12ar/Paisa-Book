-- Paisa Book Relay: single user, single device. Stores only ciphertext.
CREATE TABLE device (
  id TEXT PRIMARY KEY,                 -- single row 'me'
  pubkey TEXT NOT NULL,                -- P-256 uncompressed public key, base64url (65 bytes)
  ingest_token_hash TEXT NOT NULL,     -- hex SHA-256 of the Shortcut token
  pull_token_hash TEXT NOT NULL,       -- hex SHA-256 of the app's pull token
  paired_at INTEGER NOT NULL
);
CREATE TABLE msg (
  id TEXT PRIMARY KEY,                 -- ULID
  eph TEXT NOT NULL,                   -- ephemeral P-256 public key, base64url
  iv TEXT NOT NULL,                    -- 12-byte AES-GCM nonce, base64url
  ct TEXT NOT NULL,                    -- ciphertext+tag, base64url
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX msg_expires ON msg(expires_at);
CREATE TABLE rate (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
