import { connect } from 'node:net'

type Reply = string | number | null | Reply[]

/** Reads one reply of RESP from `text` at `at`, or `undefined` while the text is not whole yet. */
function readReply(text: string, at: number): { reply: Reply; end: number } | undefined {
  const lineEnd = text.indexOf('\r\n', at)
  if (lineEnd < 0) return undefined
  const kind = text[at]
  const head = text.slice(at + 1, lineEnd)
  const next = lineEnd + 2
  if (kind === '-') throw new Error(head)
  if (kind === '+') return { reply: head, end: next }
  if (kind === ':') return { reply: Number(head), end: next }
  if (kind === '$') {
    const length = Number(head)
    if (length < 0) return { reply: null, end: next }
    // The length counts bytes; the values of these tests are ASCII
    return text.length < next + length + 2
      ? undefined
      : { reply: text.slice(next, next + length), end: next + length + 2 }
  }
  const replies: Reply[] = []
  let end = next
  for (let index = 0; index < Number(head); index += 1) {
    const item = readReply(text, end)
    if (item === undefined) return undefined
    replies.push(item.reply)
    end = item.end
  }
  return { reply: replies, end }
}

/** One command to a Redis server, over a socket of its own: the tests read what only the queue's adapter may read with its library. */
async function command(url: string, ...args: string[]): Promise<Reply> {
  const { hostname, port } = new URL(url)
  const request = `*${String(args.length)}\r\n${args.map((arg) => `$${String(Buffer.byteLength(arg))}\r\n${arg}\r\n`).join('')}`
  return new Promise<Reply>((resolve, reject) => {
    const socket = connect(Number(port), hostname)
    let received = ''
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(request))
    socket.on('error', reject)
    socket.on('data', (chunk: string) => {
      received += chunk
      try {
        const read = readReply(received, 0)
        if (read === undefined) return
        socket.destroy()
        resolve(read.reply)
      } catch (error) {
        socket.destroy()
        reject(error instanceof Error ? error : new Error('a reply of Redis could not be read'))
      }
    })
  })
}

/** What Redis holds of a job of a queue: where it is, how often it stalled (`stc`) and how many tries it made (`atm`). */
export async function recordOfJob(
  url: string,
  prefix: string,
  queue: string,
  id: string
): Promise<{ state: string; stalled: number; tries: number }> {
  const key = (part: string): string => `${prefix}:${queue}:${part}`
  const fields = await command(url, 'HGETALL', key(id))
  const record = new Map<string, string>()
  if (Array.isArray(fields)) {
    for (let index = 0; index + 1 < fields.length; index += 2) {
      record.set(String(fields[index]), String(fields[index + 1]))
    }
  }
  const listed = async (part: string): Promise<boolean> => {
    const ids = await command(url, 'LRANGE', key(part), '0', '-1')
    return Array.isArray(ids) && ids.includes(id)
  }
  const scored = async (part: string): Promise<boolean> => (await command(url, 'ZSCORE', key(part), id)) !== null
  let state = 'gone'
  if (await scored('completed')) state = 'completed'
  else if (await scored('failed')) state = 'failed'
  else if (await scored('delayed')) state = 'delayed'
  else if (await listed('active')) state = 'active'
  else if (await listed('wait')) state = 'waiting'
  return { state, stalled: Number(record.get('stc') ?? 0), tries: Number(record.get('atm') ?? 0) }
}
