import { Hono, type Context, type Next } from "hono";
import { etag } from "hono/etag";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { langOf, type ApiError, type Lang } from "@skolia/shared/api";
import type { Entry } from "@skolia/shared/schema";
import type * as z from "zod";
import * as schemas from "@skolia/shared/schemas";
import { badRequest, describe, json, responses, scalarPage, validator } from "@skolia/util/openapi";
import { log } from "@skolia/util/log";
import { LICENSE, LICENSE_LINK, attribution, sources, wiktionaryUrl } from "./licence.ts";
import type { Found, Incoming, Lexicon } from "./ports.ts";
import { wordReadings } from "./readings.ts";
import * as api from "./schemas.ts";
import spec from "../openapi.json" with { type: "json" };

const logger = log("lexicon");

export type Deps = {
  readonly lexicon: Lexicon;
  /** Whether each response is checked against the spec (openapi.ts responses) */
  readonly checkResponses?: boolean;
};

type Env = { Variables: { version: string } };

const NO_STORE = "no-store";
const PINNED_CACHE_CONTROL = "public, max-age=31536000, immutable";
const EDGE_CACHE_CONTROL = "public, max-age=86400";

const conditional = etag({
  weak: true,
  retainedHeaders: ["Cache-Control", "ETag", "Link", "Access-Control-Allow-Origin", "Access-Control-Expose-Headers", "Vary"],
});

const TAG = "Lexicon";

const VERSION_CHANGED = json(schemas.apiError("lexicon-version-changed"), "The requested version is no longer served");
const UNAVAILABLE = json(schemas.apiError("lexicon-unavailable"), "No lexicon version is served");
const ENTRY_NOT_FOUND = json(schemas.apiError("entry-not-found", "lexicon-unavailable"), "No such entry or no lexicon version is served");
const INVALID_REQUEST = schemas.apiError("invalid-request");

type Body<S extends { schema: z.ZodType }> = z.output<S["schema"]>;
type ValidationError = z.output<typeof INVALID_REQUEST>;
export type EntryLookupError = ValidationError | Body<typeof ENTRY_NOT_FOUND> | Body<typeof VERSION_CHANGED>;
export type FormLookupError = ValidationError | Body<typeof UNAVAILABLE> | Body<typeof VERSION_CHANGED>;
const NOT_MODIFIED = { description: "The representation matches If-None-Match" } as const;

export type AppType = ReturnType<typeof createApp>;

export type { EntriesBody, EntryBody, SearchResultsBody } from "./schemas.ts";
export type { FormAudio, Found, Lexicon, ReadingSource, Readings } from "./ports.ts";

export function createApp(deps: Deps) {
  const responds = (specs: Parameters<typeof responses>[0]) => responses(specs, deps.checkResponses ?? false);

  function versioned(langOfRequest: (c: Context<Env>) => Lang) {
    return async (c: Context<Env>, next: Next) => {
      const lang = langOfRequest(c);
      const version = await deps.lexicon.served(lang);
      const requested = c.req.query("version");
      const changed = () => c.json({ error: { code: "lexicon-version-changed" } } satisfies Body<typeof VERSION_CHANGED>, 409);
      if (requested !== undefined && requested !== version) return changed();
      if (version === null) return c.json({ error: { code: "lexicon-unavailable" } } satisfies Body<typeof UNAVAILABLE>, 404);
      c.set("version", version);
      await next();
      // Once loaded points at a new version, the loader can delete the previous rows.
      // Discard any lookup that overlapped that switch before publishing it to the cache.
      if ((await deps.lexicon.served(lang)) !== version) return changed();
      if (requested !== undefined && (c.res.status === 200 || c.res.status === 304)) {
        c.header("Cache-Control", PINNED_CACHE_CONTROL);
        c.header("Cloudflare-CDN-Cache-Control", EDGE_CACHE_CONTROL);
      }
    };
  }

  return new Hono<Env>()
    .basePath("/v1")
    .use(async (c, next) => {
      c.header("Cache-Control", NO_STORE);
      c.header("Link", LICENSE_LINK);
      await next();
    })
    .use(cors({ origin: "*", allowMethods: ["GET"], exposeHeaders: ["ETag", "Link"], maxAge: 86400 }))
    .onError((error, c) => {
      if (error instanceof HTTPException && error.status < 500)
        return c.json({ error: { code: "request-rejected" } } satisfies ApiError, error.status);
      logger.error("request failed", { method: c.req.method, path: c.req.path, error });
      return c.json({ error: { code: "internal-error" } } satisfies ApiError, 500);
    })
    .get("/openapi.json", describe({ hide: true }), (c) => c.json(spec, 200, { Link: LICENSE_LINK }))
    .get("/docs", describe({ hide: true }), (c) => c.html(scalarPage("skolia lexicon", "openapi.json")))
    .get(
      "/entries/:id",
      describe({ tags: [TAG], summary: "An entry by id" }),
      validator("param", api.IdParam, badRequest()),
      validator("query", api.IncludeQuery, badRequest()),
      responds({
        200: json(api.ResolvedEntry, "The resolved entry, first in entries"),
        304: NOT_MODIFIED,
        404: ENTRY_NOT_FOUND,
        409: VERSION_CHANGED,
      }),
      versioned((c) => langOf(schemas.LemmaId.parse(c.req.param("id")))),
      conditional,
      async (c) => {
        const { id } = c.req.valid("param");
        const lang = langOf(id);
        const found = await deps.lexicon.resolve(lang, c.var.version, id, c.req.valid("query").include);
        if (found.entries.length === 0)
          return c.json({ error: { code: "entry-not-found", entry: id } } satisfies Body<typeof ENTRY_NOT_FOUND>, 404);
        return c.json({ ...entries(lang, found), requestedId: id }, 200);
      },
    )
    .get(
      "/lexicons/:lang",
      describe({ tags: [TAG], summary: "A language's lexicon", description: "The version it serves, its licence and its sources." }),
      validator("param", api.LangParam, badRequest()),
      responds({ 200: json(api.About, "The lexicon") }),
      async (c) => {
        const { lang } = c.req.valid("param");
        return c.json({ lang, version: await deps.lexicon.served(lang), license: LICENSE, sources: [...sources(lang)] }, 200);
      },
    )
    .get(
      "/lexicons/:lang/forms/:form",
      describe({ tags: [TAG], summary: "Pronunciation and recordings of a word form" }),
      validator("param", api.FormParam, badRequest()),
      validator("query", api.FormQuery, badRequest()),
      responds({
        200: json(api.FormAudio, "The form's pronunciation and recordings"),
        304: NOT_MODIFIED,
        404: UNAVAILABLE,
        409: VERSION_CHANGED,
      }),
      versioned((c) => schemas.Lang.parse(c.req.param("lang"))),
      conditional,
      async (c) => {
        const { lang, form } = c.req.valid("param");
        const { upos } = c.req.valid("query");
        return c.json(await deps.lexicon.formAudio(lang, c.var.version, form, upos), 200);
      },
    )
    .get(
      "/lexicons/:lang/search",
      describe({
        tags: [TAG],
        summary: "Search by spelling",
        description:
          "The entries whose spelling starts with q, ignoring case, diacritics and stress marks, or in Chinese whose pinyin does (with or without tones and spaces): spelt as q first, then folded to it, then names last, then the most frequent. When more than 1,000 spellings start with q, only the first 1,000 in alphabetical order are ranked.",
      }),
      validator("param", api.LangParam, badRequest()),
      validator("query", api.SearchQuery, badRequest()),
      responds({ 200: json(api.SearchResults, "The entries found"), 304: NOT_MODIFIED, 404: UNAVAILABLE, 409: VERSION_CHANGED }),
      versioned((c) => schemas.Lang.parse(c.req.param("lang"))),
      conditional,
      async (c) => {
        const { lang } = c.req.valid("param");
        const { q, limit } = c.req.valid("query");
        return c.json({ results: [...(await deps.lexicon.search(lang, c.var.version, q, limit))] }, 200);
      },
    )
    .get(
      "/lexicons/:lang/lemmas/:lemma",
      describe({
        tags: [TAG],
        summary: "Entries by spelling",
        description: "The entries whose lemma is spelt so, one per part of speech: pl/lemmas/zamek has zamek the noun.",
      }),
      validator("param", api.LemmaParam, badRequest()),
      validator("query", api.IncludeQuery, badRequest()),
      responds({ 200: json(api.Entries, "The entries"), 304: NOT_MODIFIED, 404: ENTRY_NOT_FOUND, 409: VERSION_CHANGED }),
      versioned((c) => schemas.Lang.parse(c.req.param("lang"))),
      conditional,
      async (c) => {
        const { lang, lemma } = c.req.valid("param");
        const found = await deps.lexicon.byLemma(lang, c.var.version, lemma, c.req.valid("query").include);
        if (found.entries.length === 0)
          return c.json({ error: { code: "entry-not-found", entry: lemma } } satisfies Body<typeof ENTRY_NOT_FOUND>, 404);
        return c.json(entries(lang, found), 200);
      },
    );
}

function entries(lang: Lang, found: Found): api.EntriesBody {
  return {
    entries: found.entries.map((entry) => credited(lang, entry, found.incoming.get(schemas.LemmaId.parse(entry.lemma_id)))),
    related: found.related.map((entry) => credited(lang, entry, undefined)),
    featureSets: found.featureSets === null ? {} : { [lang]: found.featureSets },
  };
}

function credited(lang: Lang, entry: Entry, incoming: Incoming | undefined): api.EntryBody {
  const readings = wordReadings(lang, entry.lemma, entry.pronunciations);
  return {
    ...entry,
    ...(readings === null ? {} : { readings }),
    sourceUrl: wiktionaryUrl(lang, entry.lemma),
    license: LICENSE,
    attribution: [...attribution(lang, entry.lemma)],
    ...(incoming === undefined ? {} : { incoming: [...incoming.relations], incomingTruncated: incoming.truncated }),
  };
}
