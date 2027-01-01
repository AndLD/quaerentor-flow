import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { extname, join } from 'node:path'

import { StubServer, type RecordedRequest, type StubReply } from './stub-server.js'

/** The folder of the committed answers of the external services (stack §4). */
export const FIXTURES = fileURLToPath(new URL('../../../fixtures', import.meta.url))

/** Reads a committed fixture, by its path under the fixtures folder. */
export function readFixture(path: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURES, path), 'utf8')) as unknown
}

/** The content types of the fixtures that are text rather than JSON, by their extension. */
const TEXT_FIXTURES: Readonly<Record<string, string>> = {
  '.xml': 'application/xml; charset=utf-8',
  '.html': 'text/html; charset=utf-8'
}

/** The reply of a committed fixture: a feed or a page as text with its content type, any other fixture as JSON. */
export function fixtureReply(path: string): StubReply {
  const contentType = TEXT_FIXTURES[extname(path)]
  return contentType === undefined
    ? { status: 200, body: readFixture(path) }
    : { status: 200, body: readFileSync(join(FIXTURES, path), 'utf8'), contentType }
}

/** A route of a replaying stub: the requests it takes and the fixture it answers when no reply is queued. */
export interface ReplayRoute {
  readonly method: string
  readonly path: RegExp
  /** The path of its fixture under the fixtures folder. */
  readonly fixture: string
}

/**
 * A stub that replays committed fixtures: each request of a route gets the next reply queued for that route, else the route's fixture. A
 * request no route takes gets 404, so a wrong address shows in the test.
 */
export class ReplayStub<Route extends string> extends StubServer {
  private readonly queued = new Map<Route, StubReply[]>()

  constructor(private readonly routes: Readonly<Record<Route, ReplayRoute>>) {
    super()
  }

  /** Queues the answer of the next request of `route`: a fixture by its path, or a body with a status (a failure of the service). */
  queueReply(route: Route, reply: { readonly fixture: string } | StubReply): void {
    const next = 'fixture' in reply ? fixtureReply(reply.fixture) : reply
    this.queued.set(route, [...(this.queued.get(route) ?? []), next])
  }

  /** The requests of `route` received so far, oldest first. */
  requestsOf(route: Route): RecordedRequest[] {
    return this.requests.filter((request) => this.routeOf(request) === route)
  }

  protected override handle(request: RecordedRequest): StubReply | Promise<StubReply> {
    const route = this.routeOf(request)
    if (route === undefined) {
      return { status: 404, body: { error: `No route of the stub takes ${request.method} ${request.path}` } }
    }
    return this.queued.get(route)?.shift() ?? fixtureReply(this.routes[route].fixture)
  }

  private routeOf(request: RecordedRequest): Route | undefined {
    return (Object.keys(this.routes) as Route[]).find(
      (name) => this.routes[name].method === request.method && this.routes[name].path.test(request.path)
    )
  }
}

/** The routes of the Tavily API that the search calls. */
export const TavilyRoute = { Search: 'search' } as const
export type TavilyRoute = (typeof TavilyRoute)[keyof typeof TavilyRoute]

/** A stub of the Tavily API: `POST /search` replays `tavily/search.json`. */
export function createTavilyStub(): ReplayStub<TavilyRoute> {
  return new ReplayStub<TavilyRoute>({
    [TavilyRoute.Search]: { method: 'POST', path: /^\/search$/, fixture: 'tavily/search.json' }
  })
}

/** The route of Google News' RSS feed that its source calls (task 8.2). */
export const GoogleNewsRoute = { Search: 'search' } as const
export type GoogleNewsRoute = (typeof GoogleNewsRoute)[keyof typeof GoogleNewsRoute]

/** A stub of Google News' RSS feed: `GET /rss/search` replays `google-news/feed.xml`. */
export function createGoogleNewsStub(): ReplayStub<GoogleNewsRoute> {
  return new ReplayStub<GoogleNewsRoute>({
    [GoogleNewsRoute.Search]: { method: 'GET', path: /^\/rss\/search$/, fixture: 'google-news/feed.xml' }
  })
}

/** The routes of two outlets' own feeds that the source of the outlets' feeds reads (task 8.3): an RSS 2.0 feed and an Atom one. */
export const OutletFeedRoute = { Rss: 'rss', Atom: 'atom' } as const
export type OutletFeedRoute = (typeof OutletFeedRoute)[keyof typeof OutletFeedRoute]

/** A stub of two outlets' feeds: `GET /rss/` replays `rss/outlet-feed.xml`, `GET /atom.xml` replays `rss/outlet-feed-atom.xml`. */
export function createOutletFeedStub(): ReplayStub<OutletFeedRoute> {
  return new ReplayStub<OutletFeedRoute>({
    [OutletFeedRoute.Rss]: { method: 'GET', path: /^\/rss\/$/, fixture: 'rss/outlet-feed.xml' },
    [OutletFeedRoute.Atom]: { method: 'GET', path: /^\/atom\.xml$/, fixture: 'rss/outlet-feed-atom.xml' }
  })
}

/** The routes of the Gemini API that the language model calls. */
export const GeminiRoute = { GenerateContent: 'generateContent' } as const
export type GeminiRoute = (typeof GeminiRoute)[keyof typeof GeminiRoute]

/** A stub of the Gemini API: `POST /v1beta/models/<model>:generateContent` replays `gemini/generate-content.json`. */
export function createGeminiStub(): ReplayStub<GeminiRoute> {
  return new ReplayStub<GeminiRoute>({
    [GeminiRoute.GenerateContent]: {
      method: 'POST',
      path: /^\/v1beta\/models\/[\w.-]+:generateContent$/,
      fixture: 'gemini/generate-content.json'
    }
  })
}

/** The reply of the Gemini API whose model answers with this JSON value, in the shape of the committed answer. */
export function geminiAnswer(answer: unknown): StubReply {
  const recorded = readFixture('gemini/generate-content.json') as { candidates: object[] }
  const content = { role: 'model', parts: [{ text: JSON.stringify(answer) }] }
  return { status: 200, body: { ...recorded, candidates: [{ ...recorded.candidates[0], content }] } }
}
