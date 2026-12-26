import type { IncomingMessage } from 'node:http'
import type { Readable } from 'node:stream'
import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Req,
  Res,
  StreamableFile
} from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { INTRO_VIDEOS, type IntroVideos } from '../application/intro-videos.js'
import { byteRangeOf } from './byte-range.js'
import { rethrowSiteError } from './site-error.js'

/**
 * What a browser may do with a file of a video: keep it for good (each upload has a new name), never read it as anything but what it is, and run
 * nothing from it. They are set once the file is found, so that an answer of 404 is never cached for a year.
 */
const FILE_HEADERS = {
  'cache-control': 'public, max-age=31536000, immutable',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'"
} as const

/** How many files are sent at once: less than the storage client's pool of connections, which the photos and the pictures use too. */
const MOST_STREAMS = 16
let streaming = 0

function setFileHeaders(response: FileResponse): void {
  for (const [header, value] of Object.entries(FILE_HEADERS)) response.setHeader(header, value)
}

/** The part of an HTTP answer that the handler sets itself. */
interface FileResponse {
  status(code: number): unknown
  setHeader(name: string, value: string): void
}

/**
 * The files of the intro videos, open to everyone (I-166) and from the service's own domain: only a file that a video of the list names is served.
 * A video is served by ranges, which players ask for (Safari plays nothing without them); the poster and the subtitles are small and are sent whole.
 */
@Controller()
export class IntroVideoFilesController {
  constructor(@Inject(INTRO_VIDEOS) private readonly videos: IntroVideos) {}

  @Get('files/site-videos/:name')
  async file(
    @Param('name') name: string,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: FileResponse
  ): Promise<StreamableFile> {
    const file = await this.videos.file(name).catch(rethrowSiteError)
    if (file === null) throw new NotFoundException('No such file')
    const ranged = file.bytes !== null
    if (ranged) response.setHeader('accept-ranges', 'bytes')
    const range = ranged ? byteRangeOf(request.headers.range, file.bytes) : null
    if (range === 'unsatisfiable') {
      response.setHeader('content-range', `bytes */${String(file.bytes)}`)
      throw new HttpException(
        { code: API_ERROR_CODE.RangeNotSatisfiable, message: 'The range is outside the file' },
        HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE
      )
    }
    const length = range === null ? file.bytes : range.end - range.start + 1
    if (request.method === 'HEAD') {
      setFileHeaders(response)
      return new StreamableFile(Buffer.alloc(0), { type: file.contentType, ...(length !== null && { length }) })
    }

    // Each answer holds one connection of the storage's pool for as long as its reader reads, so the number of answers at once is capped
    if (streaming >= MOST_STREAMS) {
      response.setHeader('retry-after', '5')
      throw new HttpException(
        { code: API_ERROR_CODE.FilesUnavailable, message: 'Too many files are being sent now' },
        HttpStatus.SERVICE_UNAVAILABLE
      )
    }
    streaming++
    let stream: Readable | null = null
    try {
      stream = await file.open(range ?? undefined).catch(rethrowSiteError)
    } finally {
      if (stream === null) streaming--
    }
    if (stream === null) throw new NotFoundException('No such file')
    stream.once('close', () => {
      streaming--
    })
    // Kept for good only once the file is found and read: an answer that is an error is never cached for a year
    setFileHeaders(response)
    if (range !== null) {
      response.status(HttpStatus.PARTIAL_CONTENT)
      response.setHeader('content-range', `bytes ${String(range.start)}-${String(range.end)}/${String(file.bytes)}`)
    }
    return new StreamableFile(stream, { type: file.contentType, ...(length !== null && { length }) })
  }
}
