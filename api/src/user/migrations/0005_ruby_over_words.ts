// Whether the reader shows each word's reading over it, as ruby (pinyin over Chinese).
export const up = `
ALTER TABLE settings ADD COLUMN ruby_over_words INTEGER NOT NULL DEFAULT 0 CHECK (ruby_over_words IN (0, 1));
`;

export const down = `
ALTER TABLE settings DROP COLUMN ruby_over_words;
`;
