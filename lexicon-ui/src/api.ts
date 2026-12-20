// The lexicon's API (lexicon-api/src/app.ts), typed by its routes, at base: /api/lexicon in
// skolia, which passes it through, and the lexicon app's own origin.
import { hc } from "hono/client";
import type { AppType, EntriesBody, FormAudio, SearchResultsBody } from "@skolia/lexicon/app";
import { lemmaParam, type Lang, type LemmaId } from "@skolia/shared/api";
import { failure } from "@skolia/shared/api-errors";
import type { Upos } from "@skolia/shared/schema";

export class LexiconVersionChanged extends Error {}

export type LexiconApi = ReturnType<typeof lexiconApi>;

export function lexiconApi(base: string) {
  const lexicon = hc<AppType>(base).v1;
  return {
    async entry(id: LemmaId, version: string | null): Promise<EntriesBody | null> {
      const response: Response = await lexicon.entries[":id"].$get(
        { param: { id: lemmaParam(id) }, query: version === null ? {} : { version } },
        { init: { credentials: "omit" } },
      );
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (response.status === 409) throw new LexiconVersionChanged("The lexicon changed during lookup");
      if (!response.ok) throw await failure(response);
      return (await response.json()) as EntriesBody;
    },

    async formAudio(lang: Lang, form: string, upos: Upos, version: string | null): Promise<FormAudio> {
      const response: Response = await lexicon.lexicons[":lang"].forms[":form"].$get(
        { param: { lang, form: encodeURIComponent(form) }, query: { upos, ...(version === null ? {} : { version }) } },
        { init: { credentials: "omit" } },
      );
      if (response.status === 404) return { pronunciations: [], recordings: [] };
      if (response.status === 409) throw new LexiconVersionChanged("The lexicon changed during lookup");
      if (!response.ok) throw await failure(response);
      return (await response.json()) as FormAudio;
    },

    async search(lang: Lang, q: string, version: string | null): Promise<SearchResultsBody> {
      const response: Response = await lexicon.lexicons[":lang"].search.$get(
        { param: { lang }, query: { q, ...(version === null ? {} : { version }) } },
        { init: { credentials: "omit" } },
      );
      if (response.status === 409) throw new LexiconVersionChanged("The lexicon changed during the search");
      if (!response.ok) throw await failure(response);
      return (await response.json()) as SearchResultsBody;
    },

    async info(lang: Lang) {
      const response = await lexicon.lexicons[":lang"].$get({ param: { lang } }, { init: { cache: "no-store", credentials: "omit" } });
      if (!response.ok) throw await failure(response);
      return response.json();
    },
  };
}
