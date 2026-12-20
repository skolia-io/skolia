-- Each folded prefix that more search_key rows start with than a search reads in key order
-- (SEARCH_WINDOW, lexicon-api/src/ports.ts), and the entries it ranks first among them: names
-- last, then the most frequent, at most 100 (lexicon/search.py). A search for such a prefix
-- ranks these, or the first keys alphabetically would crowd out the common words (pr, przez).
CREATE TABLE search_prefix (
  prefix TEXT NOT NULL,
  version TEXT NOT NULL,
  rank INTEGER NOT NULL CHECK (rank >= 0),
  key TEXT NOT NULL,
  lemma_id TEXT NOT NULL,
  zipf INTEGER NOT NULL CHECK (zipf >= 0),
  PRIMARY KEY (prefix, version, rank)
) STRICT, WITHOUT ROWID;
