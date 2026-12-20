import { expect, test, type Page } from "@playwright/test";
import type { Annotation } from "@skolia/shared/api";
import { ANNA, LALKA, XIAOMING, serve, shortAudio } from "./api.ts";

/** Opens the page at hash and checks none of the API requests it made failed. */
async function open(
  page: Page,
  hash: string,
  {
    signedIn = true,
    annotations,
    rubyOverWords = false,
  }: { signedIn?: boolean; annotations?: readonly Annotation[]; rubyOverWords?: boolean } = {},
): Promise<void> {
  const failed = await serve(page, { signedIn, rubyOverWords, ...(annotations ? { annotations } : {}) });
  await page.goto(`/${hash}`);
  await page.waitForLoadState("networkidle");
  expect(failed).toEqual([]);
}

test("explore, signed out", async ({ page }) => {
  await open(page, "#/?lang=pl", { signedIn: false });
  await expect(page.getByText("Lalka")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Lalka to reading lists" })).toHaveCount(0);
  await expect(page).toHaveScreenshot("explore-signed-out.png", { fullPage: true });
});

test("explore, languages", async ({ page }) => {
  await open(page, "#/");
  await page.getByRole("link", { name: "Polski" }).click();
  await expect(page.getByText("Lalka")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("link", { name: "Русский" })).toBeVisible();
  await expect(page).toHaveScreenshot("explore-languages.png");
});

test("explore", async ({ page }) => {
  await open(page, "#/?lang=pl");
  await expect(page.getByText("Lalka")).toBeVisible();
  await expect(page).toHaveScreenshot("explore.png", { fullPage: true });
});

test("my list", async ({ page }) => {
  await open(page, "#/list");
  await expect(page.getByRole("link", { name: "Book club" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Finished/ })).toBeVisible();
  await expect(page).toHaveScreenshot("my-list.png", { fullPage: true });
  await page.getByRole("link", { name: /^Reading now/ }).click();
  await expect(page.getByText("Lalka", { exact: true })).toBeVisible();
});

test("explore, reading list menu", async ({ page }) => {
  await open(page, "#/?lang=en");
  const trigger = page.getByRole("button", { name: "Add The Tale of Peter Rabbit to reading lists" });
  const menu = page.locator("[popover]:popover-open");
  const toRead = menu.getByRole("checkbox", { name: "To read", exact: true });
  const bookClub = menu.getByRole("checkbox", { name: "Book club", exact: true });
  await trigger.press("Enter");
  await expect(toRead).toBeVisible();
  await expect(toRead).not.toBeChecked();
  await expect(page).toHaveScreenshot("explore-reading-list-menu.png");
  await toRead.check();
  await expect(toRead).toBeEnabled();
  await bookClub.check();
  await expect(bookClub).toBeEnabled();
  await expect(toRead).toBeChecked();
  await expect(bookClub).toBeChecked();
  await expect(page).toHaveScreenshot("explore-reading-list-expanded.png");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(toRead).toBeChecked();
  await expect(bookClub).toBeChecked();
  await toRead.uncheck();
  await expect(toRead).toBeEnabled();
  await expect(bookClub).toBeChecked();
  await expect(toRead).not.toBeChecked();
  await menu.getByRole("button", { name: /New list/ }).click();
  await menu.getByLabel("New list name").fill("Rabbit stories");
  await menu.getByRole("button", { name: "Create", exact: true }).click();
  await expect(menu.getByRole("checkbox", { name: "Rabbit stories", exact: true })).toBeChecked();
});

test("reader, a document can belong to several lists", async ({ page }) => {
  await open(page, `#/doc/${LALKA}`);
  await page.getByRole("button", { name: "Add to reading lists", exact: true }).click();
  const menu = page.locator("[popover]:popover-open");
  const bookClub = menu.getByRole("checkbox", { name: "Book club", exact: true });
  const toRead = menu.getByRole("checkbox", { name: "To read", exact: true });
  await expect(bookClub).toBeChecked();
  await toRead.check();
  await expect(toRead).toBeEnabled();
  await expect(bookClub).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("reading lists, detail and management", async ({ page }) => {
  await open(page, "#/list");
  await page.getByRole("link", { name: "Book club" }).click();
  await expect(page.getByRole("heading", { name: "Book club", exact: true, level: 2 })).toBeVisible();
  await expect(page.getByText("Lalka", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("reading-list-detail.png", { fullPage: true });
  await page.getByLabel("Language", { exact: true }).selectOption("fr");
  await expect(page.getByText("Lalka", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("No texts here yet", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.getByLabel("List name", { exact: true }).fill("Monthly book club");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { name: "Monthly book club", exact: true, level: 2 })).toBeVisible();
  await page.getByRole("button", { name: "Delete list", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete list", exact: true }).click();
  await expect(page.getByRole("button", { name: "New list", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Monthly book club" })).toBeHidden();
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await page.getByLabel("New list name").fill("My new list");
  await page.getByRole("button", { name: "Create list", exact: true }).click();
  await expect(page.getByRole("link", { name: "My new list" })).toBeVisible();
  await page.getByLabel("Find a reading list").fill("new list");
  await expect(page.getByRole("link", { name: "To read" })).toBeHidden();
  await page.getByRole("link", { name: "My new list" }).click();
  await expect(page.getByText("No texts here yet", { exact: false })).toBeVisible();
});

test("explore, tag filter", async ({ page }) => {
  await open(page, "#/?lang=pl");
  await page.getByLabel("Tags").click();
  await page.getByLabel("level · B1").check();
  await page.getByLabel("level · C1").check();
  await expect(page.getByText("1 text", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("explore-tag-filter.png");
});

test("explore, tag menu fits on a narrow phone", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Uses a narrow touch viewport");
  const width = 360;
  await page.setViewportSize({ width, height: 700 });
  await open(page, "#/?lang=pl");
  await page.getByLabel("Tags").tap();
  const menu = page.locator(".tag-filter .menu");
  await expect(menu).toBeVisible();
  const bounds = (await menu.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
  await expect(page).toHaveScreenshot("explore-tag-menu-narrow-phone.png");
  await menu.getByLabel("level · C1").check();
  await expect(page.getByText("1 text", { exact: true })).toBeVisible();
});

test("account menu", async ({ page }) => {
  await open(page, "#/");
  await page.getByRole("button", { name: "Account: Ada Lovelace" }).click();
  await expect(page.getByText("Signed in as")).toBeVisible();
  await expect(page).toHaveScreenshot("account-menu.png");
});

test("nav drawer", async ({ page, isMobile }) => {
  test.skip(!isMobile, "On a desktop the links are in the bar");
  await open(page, "#/list");
  // From the keyboard: a click leaves the pointer where Explore opens, and whether Chromium
  // then draws it hovered differs from machine to machine, even after the pointer moves away
  await page.getByRole("button", { name: "Menu" }).press("Enter");
  await expect(page.getByRole("link", { name: "Review" })).toBeVisible();
  await expect(page).toHaveScreenshot("nav-drawer.png");
});

test("dictionary, languages", async ({ page }) => {
  await open(page, "#/dictionary", { signedIn: false });
  await page.getByRole("link", { name: /Polski/ }).click();
  await expect(page.getByRole("link", { name: "Polish: pick another language" })).toBeVisible();
  await page.goto("#/dictionary");
  await page.mouse.move(1, 700);
  await expect(page).toHaveScreenshot("dictionary-languages.png", { fullPage: true });
});

test("dictionary, search", async ({ page }) => {
  await open(page, "#/dictionary/pl?q=sk", { signedIn: false });
  await expect(page.getByRole("link", { name: /sklep/ })).toBeVisible();
  await expect(page).toHaveScreenshot("dictionary-search.png", { fullPage: true });
  await page.getByRole("link", { name: /sklep/ }).click();
  await expect(page.getByRole("heading", { name: "sklep", level: 2 })).toBeVisible();
});

test("dictionary, entry", async ({ page }) => {
  await open(page, "#/dictionary/entry/pl%3Asklep%3ANOUN", { signedIn: false });
  await expect(page.getByRole("heading", { name: "sklep", level: 2 })).toBeVisible();
  await expect(page).toHaveScreenshot("dictionary-entry.png", { fullPage: true });
});

test("about", async ({ page }) => {
  await open(page, "#/about");
  await expect(page).toHaveScreenshot("about.png");
});

test("analysis", async ({ page }) => {
  await open(page, "#/analysis");
  await page.getByText("took 6.0 s").click();
  await expect(page).toHaveScreenshot("analysis.png", { fullPage: true });
});

test("upload", async ({ page }) => {
  await open(page, "#/upload");
  await page.getByLabel("Licence", { exact: true }).selectOption("all-rights-reserved");
  await expect(page).toHaveScreenshot("upload.png", { fullPage: true });
});

test("settings", async ({ page }) => {
  await open(page, "#/settings");
  await expect(page.getByLabel("New words a day")).toHaveValue("10");
  await expect(page).toHaveScreenshot("settings.png", { fullPage: true });
  await page.getByLabel("New words a day").fill("12");
  await page.getByLabel("New words a day").press("Enter");
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByLabel("New words a day")).toHaveValue("12");
});

test("cards", async ({ page }) => {
  await open(page, "#/cards/pl");
  await expect(page.getByText("Due in 4 days")).toBeVisible();
  await expect(page).toHaveScreenshot("cards.png", { fullPage: true });
});

test("cards, one deleted", async ({ page }) => {
  await open(page, "#/cards/pl");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("listitem").filter({ hasText: "wojna" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("New", { exact: true })).toBeHidden();
  await expect(page).toHaveScreenshot("cards-deleted.png", { fullPage: true });
});

test("review, languages", async ({ page }) => {
  await open(page, "#/review");
  await expect(page.getByText("6 new")).toBeVisible();
  await expect(page).toHaveScreenshot("review-languages.png", { fullPage: true });
});

test("review, front", async ({ page }) => {
  await open(page, "#/review/pl");
  await expect(page.getByText("sklep", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("review-front.png", { fullPage: true });
});

test("review, answer", async ({ page }) => {
  await open(page, "#/review/pl");
  await page.getByRole("button", { name: "Show answer" }).click();
  await page.getByText("Forms", { exact: true }).click();
  await expect(page).toHaveScreenshot("review-answer.png", { fullPage: true });
});

/** Grades the cards before the cloze card Good, so it's the one shown. */
async function toCloze(page: Page): Promise<void> {
  await open(page, "#/review/pl");
  for (const _ of [0, 1]) {
    await page.getByRole("button", { name: "Show answer" }).click();
    await page.getByRole("button", { name: "Good" }).click();
  }
  await expect(page.getByText("(kolacja)")).toBeVisible();
}

test("review, cloze", async ({ page }) => {
  await toCloze(page);
  await expect(page).toHaveScreenshot("review-cloze.png", { fullPage: true });
});

test("review, cloze answer", async ({ page }) => {
  await toCloze(page);
  await page.getByRole("button", { name: "Show answer" }).click();
  await page.getByText("Forms", { exact: true }).click();
  await expect(page).toHaveScreenshot("review-cloze-answer.png", { fullPage: true });
});

test("reader", async ({ page }) => {
  await open(page, `#/doc/${LALKA}`);
  await expect(page.locator("article")).toContainText("W początkach roku 1878");
  await expect(page).toHaveScreenshot("reader.png", { fullPage: true });
});

// No gutter for a word or a phrase: its words are underlined, and their word sheets play it
test("word sheet, recordings of a word and a phrase it's in", async ({ page }) => {
  await open(page, `#/doc/${LALKA}`, { annotations: shortAudio });
  const text = page.locator("article");
  await expect(text.locator(".w.recorded")).toHaveText(["roku", "1878", "Stefano", "warszawscy", "kupcy", "jadłodajni"]);
  await expect(page.getByRole("button", { name: /^(Play|Pause) “/u })).toHaveCount(0);
  await text.locator(".w", { hasText: /^kupcy$/u }).click();
  const sheet = page.getByRole("complementary", { name: "Word details" });
  const phrase = sheet.getByRole("button", { name: "Play “warszawscy kupcy”" });
  await expect(phrase).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Play “kupcy”" })).toBeVisible();
  await expect(page).toHaveScreenshot("word-sheet-recordings.png");
  await phrase.click();
  const pause = sheet.getByRole("button", { name: "Pause “warszawscy kupcy”" });
  await expect(pause).toBeVisible();
  await expect(text.locator(".w.playing")).toHaveText(["warszawscy", "kupcy"]);
  await pause.click();
  await expect(phrase).toBeVisible();
});

test("reader, a paragraph playing", async ({ page }) => {
  await open(page, `#/doc/${LALKA}`);
  const play = page.getByRole("button", { name: "Play “W renomowanej jadłodajni…”" });
  const pause = page.getByRole("button", { name: "Pause “W renomowanej jadłodajni…”" });
  await play.click();
  await expect(pause).toBeVisible();
  // Off the button, so it isn't drawn hovered
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot("reader-playing.png", { fullPage: true });
  await pause.click();
  await expect(play).toBeVisible();
});

// The words are one tab stop, between the play buttons of the paragraphs
test("reader, one tab stop for the text", async ({ page }) => {
  await open(page, `#/doc/${LALKA}`);
  const text = page.locator("article");
  await page.getByRole("link", { name: "wolnelektury.pl" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Play “W początkach roku 1878, kiedy…”" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(text.locator(".w:focus")).toHaveText("W");
  await page.keyboard.press("ArrowRight");
  await expect(text.locator(".w.selected:focus")).toHaveText("W");
  await page.keyboard.press("ArrowRight");
  await expect(text.locator(".w:focus")).toHaveText("początkach");
  await expect(text.locator(".w.selected")).toHaveText("początkach");
  await page.keyboard.press("ArrowLeft");
  await expect(text.locator(".w:focus")).toHaveText("W");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Play “W renomowanej jadłodajni…”" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(text.locator(".w:focus")).toHaveText("W");
});

test("reader, edit dialog", async ({ page }) => {
  await open(page, `#/doc/${LALKA}`);
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete…" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // Where the click's scroll leaves the body varies; the confirmation is at its end
  await page.locator(".modal-body").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  // Off Keep it, which is where Delete… was and is sometimes drawn hovered
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot("reader-edit.png");
});

// początkach: under w, which gives it its case, so the sheet has a Why and the text a trigger
const WORD = `#/doc/${LALKA}?w=0.1`;

test("word sheet", async ({ page }) => {
  await open(page, WORD);
  await expect(page.getByRole("complementary", { name: "Word details" })).toBeVisible();
  await expect(page).toHaveScreenshot("word-sheet.png");
});

test("word sheet, all meanings unfold and fold", async ({ page }) => {
  await open(page, WORD);
  const senses = page.getByRole("complementary", { name: "Word details" }).locator("ol.senses > li");
  await expect(senses).toHaveCount(3);
  await page.getByRole("button", { name: "All 11 meanings" }).click();
  await expect(senses).toHaveCount(11);
  await page.getByRole("button", { name: "Fewer meanings" }).click();
  await expect(senses).toHaveCount(3);
});

// wiele: its lemma's own form, but the object of mówiono, so accusative, and a cloze card
test("word sheet, a form that is its lemma", async ({ page }) => {
  await open(page, `#/doc/${LALKA}?w=1.21`);
  await expect(page.getByRole("button", { name: "Add wiele to your cards, with this sentence to practise wiele" })).toBeVisible();
  await expect(page).toHaveScreenshot("word-sheet-lemma-form.png");
});

// papieża: known, with no cards left, so learnt again only when asked
test("word sheet, a known word", async ({ page }) => {
  await open(page, `#/doc/${LALKA}?w=0.16`);
  await expect(page.getByRole("button", { name: "You know papież. Learn it again" })).toBeVisible();
  await expect(page).toHaveScreenshot("word-sheet-known.png");
});

test("word sheet, scrolled", async ({ page, isMobile }) => {
  await open(page, WORD);
  // On a phone the handle gives the sheet the screen; on a desktop it's hidden
  if (isMobile) await page.getByRole("button", { name: "Expand" }).click();
  await page.getByRole("complementary", { name: "Word details" }).evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(page).toHaveScreenshot("word-sheet-end.png");
});

test("sentence, arcs", async ({ page }) => {
  await open(page, `${WORD}&view=sentence`);
  await expect(page.getByRole("group", { name: "Sentence structure" })).toBeVisible();
  await expect(page).toHaveScreenshot("sentence-arcs.png");
});

test("sentence, tree", async ({ page }) => {
  await open(page, `${WORD}&view=sentence&draw=tree&whole=1`);
  await expect(page.getByRole("group", { name: "Sentence structure" })).toBeVisible();
  await expect(page).toHaveScreenshot("sentence-tree.png");
});

test("reader, Chinese", async ({ page }) => {
  await open(page, `#/doc/${XIAOMING}`);
  const text = page.locator("article");
  await expect(text).toHaveAttribute("lang", "zh-Hans");
  await expect(text.locator(".w").first()).toHaveText("小明");
  await expect(page).toHaveScreenshot("reader-chinese.png", { fullPage: true });
});

// Signed in, with the account's setting on: 小明 read by its characters, the rest by the dictionary
test("reader, Chinese, pinyin over words", async ({ page }) => {
  await open(page, `#/doc/${XIAOMING}`, { rubyOverWords: true });
  const text = page.locator("article");
  await expect(text.locator(".w").first().locator("rt")).toHaveText(["xiǎo", "míng"]);
  await expect(text.getByText("běn", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("reader-chinese-ruby.png", { fullPage: true });
});

// Signed out, the setting is this browser's
test("settings, signed out, pinyin over words", async ({ page }) => {
  await open(page, "#/settings", { signedIn: false });
  await page.getByLabel("Pronunciation over words").check();
  await expect(page).toHaveScreenshot("settings-signed-out.png", { fullPage: true });
  await page.goto(`/#/doc/${XIAOMING}`);
  await expect(page.locator("article rt").first()).toHaveText("xiǎo");
});

// 小明: a name the lexicon lacks, read by its characters
test("word sheet, Chinese, a word the lexicon lacks", async ({ page }) => {
  await open(page, `#/doc/${XIAOMING}?w=0.0`);
  const sheet = page.getByRole("complementary", { name: "Word details" });
  await expect(sheet.locator("h2 rt")).toHaveText(["xiǎo", "míng"]);
  await expect(sheet.getByText("xiǎo míng", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("word-sheet-chinese-characters.png");
});

// 本: one reading, so pinyin above it, and a measure word hanging from its number
test("word sheet, Chinese", async ({ page }) => {
  await open(page, `#/doc/${XIAOMING}?w=1.7`);
  const sheet = page.getByRole("complementary", { name: "Word details" });
  await expect(sheet.locator("h2 rt")).toHaveText(["běn"]);
  await expect(sheet.getByText("measure word with")).toBeVisible();
  await expect(page).toHaveScreenshot("word-sheet-chinese.png");
});

for (const [name, word, table, form] of [
  ["a noun", "1.4", "Declension", "го́роде"],
  ["an adjective", "1.3", "Declension", "ста́ром"],
  ["a verb", "2.2", "Past", "чита́ла"],
  ["a participle", "2.6", "Past passive participle", "напи́санную"],
] as const) {
  test(`word sheet, Russian, ${name}`, async ({ page }) => {
    await open(page, `#/doc/${ANNA}?w=${word}`);
    const sheet = page.getByRole("complementary", { name: "Word details" });
    await sheet.locator("summary", { hasText: new RegExp(`^${table}$`, "iu") }).click();
    const current = sheet.locator(".current", { hasText: form }).first();
    await current.scrollIntoViewIfNeeded();
    await expect(current).toBeVisible();
    await expect(page).toHaveScreenshot(`word-sheet-russian-${name.split(" ")[1]}.png`);
  });
}
