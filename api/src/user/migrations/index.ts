import * as initial from "./0001_initial.ts";
import * as readingLists from "./0002_reading_lists.ts";
import * as rateWindows from "./0003_rate_windows.ts";
import * as words from "./0004_words.ts";
import * as rubyOverWords from "./0005_ruby_over_words.ts";
import * as textScale from "./0006_text_scale.ts";

export interface Migration {
  version: number;
  name: string;
  up: string;
  down: string;
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "initial", ...initial },
  { version: 2, name: "reading_lists", ...readingLists },
  { version: 3, name: "rate_windows", ...rateWindows },
  { version: 4, name: "words", ...words },
  { version: 5, name: "ruby_over_words", ...rubyOverWords },
  { version: 6, name: "text_scale", ...textScale },
];
