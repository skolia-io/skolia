// The reading text's size, a multiplier of its usual size, and one per language in place of
// it: a JSON object from language to multiplier.
export const up = `
ALTER TABLE settings ADD COLUMN text_scale REAL NOT NULL DEFAULT 1 CHECK (text_scale BETWEEN 0.75 AND 2);
ALTER TABLE settings ADD COLUMN text_scale_by_lang TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(text_scale_by_lang) AND json_type(text_scale_by_lang) = 'object');
`;

export const down = `
ALTER TABLE settings DROP COLUMN text_scale_by_lang;
ALTER TABLE settings DROP COLUMN text_scale;
`;
