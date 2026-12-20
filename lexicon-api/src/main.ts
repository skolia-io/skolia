// skolia-lexicon on Cloudflare Workers (lexicon-api/wrangler.jsonc): the lexicon's public API
// (app.ts) under /v1 at lexicon.skolia.io, the lexicon app (lexicon-app/) at its root, and
// LexiconService, which the API binds for its cards and to pass /api/lexicon/* on to both.
import { WorkerEntrypoint } from "cloudflare:workers";
import type { LemmaId, Lookup } from "@skolia/shared/api";
import { createApp } from "./app.ts";
import { D1Lexicon, lexiconsOf, type LexiconBindings } from "./store.ts";

type Env = LexiconBindings & {
  /** The lexicon app's build (wrangler.jsonc assets) */
  ASSETS: Fetcher;
};

/** The API for /v1, the app for the rest. Requests to the hostname reach the Worker only for
 * /v1 (run_worker_first); a service binding's reach it for every path. */
function serve(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname !== "/v1" && !pathname.startsWith("/v1/")) return env.ASSETS.fetch(request);
  return createApp({ lexicon: new D1Lexicon(lexiconsOf(env), "first-primary") }).fetch(request, env, ctx);
}

export class LexiconService extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Response | Promise<Response> {
    return serve(request, this.env, this.ctx);
  }

  async entries(ids: readonly LemmaId[]): Promise<Lookup> {
    return await new D1Lexicon(lexiconsOf(this.env)).entries(ids);
  }
}

export default { fetch: serve } satisfies ExportedHandler<Env>;
