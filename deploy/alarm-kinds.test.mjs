// The kinds of message of the alarm chat (I-245): the scripts of the server and the watch on GitHub hold the same list as the contracts, which the API,
// the page of the admin area and the senders outside the API all read. A message with no kind cannot be sent, and a kind that nobody sends is a switch for nothing.
// Run: npm run test:deploy
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** The kinds of the contracts' list by the sender that is named in it: `{ id: 'x', sender: SENDER.Server, … }` */
function kindsBy(sender) {
  const list = read('packages/contracts/src/notifications/alarm-kinds.ts')
  return [...list.matchAll(/\{\s*id: '([a-z_]+)',\s*sender: SENDER\.(\w+),/g)]
    .filter(([, , by]) => by === sender)
    .map(([, id]) => id)
}

const SCRIPTS = {
  monitoring: read('deploy/service/server/monitoring.sh'),
  service: read('deploy/service/server/service.sh'),
  backup: read('deploy/service/server/backup.sh'),
  watch: read('deploy/site-watch.sh')
}
const SERVER_KINDS = kindsBy('Server')
const WATCH_KINDS = kindsBy('Watch')

describe('the kinds of the alarm chat that the scripts send', () => {
  it('are every kind that the list gives to the server, and the one that it gives to the watch on GitHub', () => {
    assert.ok(SERVER_KINDS.length >= 10, 'the list names the server kinds')
    const accepted = SCRIPTS.monitoring.match(/known_kind\(\) \{\n {2}case "\$1" in\n([^\n]+)\n/)?.[1] ?? ''
    assert.deepEqual(
      accepted
        .trim()
        .replace(/ \) return 0 ;;$/, '')
        .replace(/\) return 0 ;;$/, '')
        .split(' | ')
        .sort(),
      [...SERVER_KINDS].sort()
    )
    assert.deepEqual(WATCH_KINDS, ['site_not_answering'])
    assert.match(SCRIPTS.watch, /switched_off site_not_answering/)
  })

  it('are all used by a script, and every call of `alarm` or `notify` names one of them', () => {
    const all = Object.values(SCRIPTS).join('\n')
    for (const kind of [...SERVER_KINDS, ...WATCH_KINDS]) assert.ok(new RegExp(`\\b${kind}\\b`).test(all), kind)

    const calls = [...(SCRIPTS.service + SCRIPTS.backup).matchAll(/(?:\bnotify|monitoring\.sh"? alarm) +(\S+)/g)]
    // The definition of `notify` itself, which hands its own arguments on, and its comment are not calls
    const named = calls.map(([, word]) => word).filter((word) => !word.startsWith('<') && !word.startsWith('"$'))
    assert.ok(named.length >= 4, 'the scripts call it')
    for (const word of named) assert.ok(SERVER_KINDS.includes(word), `a call with no kind of the list: ${word}`)
  })

  it('name the kind of each of the server’s own alarms and of each name of the services’ list', () => {
    const body = SCRIPTS.monitoring.slice(
      SCRIPTS.monitoring.indexOf('kind_of_notice() {'),
      SCRIPTS.monitoring.indexOf('#   notice <name>')
    )
    const own = [...body.matchAll(/\) echo ([a-z_]+) ;;/g)].map(([, kind]) => kind)
    assert.deepEqual(own.sort(), ['certificate_ending', 'disk_full', 'domain_ending', 'restart_wanted'])
    assert.match(SCRIPTS.monitoring, /kind=services_down\n\s+\[ "\$name" != backup \] \|\| kind=backup_late/)
  })
})
