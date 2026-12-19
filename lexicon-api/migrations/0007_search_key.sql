-- The spellings an entry is found by in a search, folded (lexicon/search.py): its lemma, how
-- a dictionary writes it, and in Chinese its pinyin. A search seeks a prefix of key and ranks
-- what it finds by zipf, the lemma's frequency (wordfreq's Zipf scale, times 100).
CREATE TABLE search_key (
  key TEXT NOT NULL,
  version TEXT NOT NULL,
  lemma_id TEXT NOT NULL,
  zipf INTEGER NOT NULL CHECK (zipf >= 0),
  PRIMARY KEY (key, version, lemma_id)
) STRICT, WITHOUT ROWID;
