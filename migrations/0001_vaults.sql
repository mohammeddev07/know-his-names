-- Encrypted progress vaults. The service can't read what it stores here.
CREATE TABLE vaults (
  id TEXT PRIMARY KEY,
  -- SHA-256 of the access token, as hex. The token itself is never stored.
  token_hash TEXT NOT NULL,
  revision INTEGER NOT NULL,
  -- The ciphertext in two halves, so each fits D1's 2 MB limit for one value
  -- while it travels as hex. Both are NULL once the vault has been deleted.
  head BLOB,
  tail BLOB,
  -- Days since 1970-01-01 (UTC).
  last_used_day INTEGER NOT NULL
);

CREATE INDEX vaults_last_used_day ON vaults (last_used_day);

-- One random key a day for hashing network addresses. Once it is deleted, that
-- day's hashes can't be linked back to an address.
CREATE TABLE creation_keys (
  day INTEGER PRIMARY KEY,
  key TEXT NOT NULL
);

CREATE TABLE creation_counts (
  day INTEGER NOT NULL,
  network TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, network)
) WITHOUT ROWID;
