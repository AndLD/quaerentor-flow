#!/usr/bin/env node
// Provisions the VM of news-bot in Oracle Cloud through the OCI CLI (guide: docs/operations/deployment.md, section 1): a VCN, an internet gateway, a security list with port 22 only,
// a public subnet, an Always Free instance and a reserved public IP. It finds each resource by name and creates only what is missing, so a second run changes nothing. It deletes nothing.
// Without --apply it is a plan: it reads (list and get calls only), prints the changes it would make and makes none. The owner reads the plan and confirms before --apply.
//
// Usage: node deploy/provision-oci.mjs --compartment-id <ocid> [--apply] [--profile DEFAULT] [--name news-bot] [--ssh-public-key ~/.ssh/news-bot-vm.pub]
//                                      [--shape VM.Standard.A1.Flex] [--ocpus 1] [--memory-gb 6]
// The compartment OCID may also come from OCI_COMPARTMENT_ID. The script passes the path of the public key to the CLI and never reads a key itself.
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Always Free limits per shape (Ampere as it was when 0.1.0 was made, 4 OCPU and 24 GB in all, now 2 and 12; and two micro instances of a fixed size). */
export const FREE_SHAPES = {
  'VM.Standard.A1.Flex': { flexible: true, maxOcpus: 4, maxMemoryGb: 24 },
  'VM.Standard.E2.1.Micro': { flexible: false }
}

const CAPACITY_ANSWER = /out of (host )?capacity/i
const VCN_CIDR = '10.0.0.0/16'
const SUBNET_CIDR = '10.0.0.0/24'
const ANYWHERE = '0.0.0.0/0'
const GONE = new Set(['TERMINATED', 'TERMINATING'])

/** Thrown for a wrong use, a refused shape or a failed call; its message holds what the CLI said, which carries no secret. */
export class ProvisionError extends Error {}

/** Reads the command line into options; throws on an unknown option or a missing compartment. */
export function parseArguments(argv, env = {}) {
  const options = {
    apply: false,
    profile: 'DEFAULT',
    name: 'news-bot',
    sshPublicKey: join(homedir(), '.ssh', 'news-bot-vm.pub'),
    shape: 'VM.Standard.A1.Flex',
    ocpus: 1,
    memoryGb: 6,
    compartmentId: env.OCI_COMPARTMENT_ID
  }
  const valued = {
    '--profile': 'profile',
    '--name': 'name',
    '--ssh-public-key': 'sshPublicKey',
    '--shape': 'shape',
    '--compartment-id': 'compartmentId'
  }
  const numeric = { '--ocpus': 'ocpus', '--memory-gb': 'memoryGb' }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--apply') {
      options.apply = true
    } else if (arg in valued || arg in numeric) {
      const value = argv[++i]
      if (value === undefined) {
        throw new ProvisionError(`${arg} needs a value`)
      }
      if (arg in numeric) {
        options[numeric[arg]] = Number(value)
      } else {
        options[valued[arg]] = value
      }
    } else {
      throw new ProvisionError(`unknown option ${arg}`)
    }
  }
  if (!options.compartmentId) {
    throw new ProvisionError('give --compartment-id (or OCI_COMPARTMENT_ID)')
  }
  return options
}

/** Refuses a shape that is not Always Free, or a size above the free limits. */
export function checkShape({ shape, ocpus, memoryGb }) {
  const free = FREE_SHAPES[shape]
  if (!free) {
    throw new ProvisionError(`shape ${shape} is not Always Free; allowed: ${Object.keys(FREE_SHAPES).join(', ')}`)
  }
  if (free.flexible && !(ocpus > 0 && ocpus <= free.maxOcpus && memoryGb > 0 && memoryGb <= free.maxMemoryGb)) {
    throw new ProvisionError(
      `${shape} is free up to ${free.maxOcpus} OCPU and ${free.maxMemoryGb} GB; asked ${ocpus} OCPU and ${memoryGb} GB`
    )
  }
}

/** The real runner: the OCI CLI with the owner's profile. Returns `{ status, stdout, stderr }`. */
export function ociRunner(profile) {
  return (args) => {
    const result = spawnSync('oci', [...args, '--profile', profile], { encoding: 'utf8' })
    if (result.error) {
      return { status: 1, stdout: '', stderr: `cannot run the OCI CLI: ${result.error.message}` }
    }
    return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr }
  }
}

/**
 * Plans or applies the provisioning. `oci(args)` runs the CLI. Returns `{ actions, ids, publicIp }`: the changes made (or, in the plan mode, that would be made).
 * A resource that does not exist yet has an id like `<vcn>` in the plan mode, and nothing that depends on it is looked up.
 */
export function provision(oci, options) {
  checkShape(options)
  const { apply, compartmentId: compartment, name } = options
  const actions = []
  const planned = (id) => typeof id === 'string' && id.startsWith('<')

  const call = (args) => {
    const { status, stdout, stderr } = oci(args)
    if (status !== 0) {
      throw new ProvisionError(`oci ${args.slice(0, 3).join(' ')} failed: ${(stderr || stdout).trim()}`)
    }
    return stdout.trim() === '' ? undefined : JSON.parse(stdout).data
  }
  const list = (args, parent) =>
    planned(parent) ? [] : (call(args) ?? []).filter((item) => !GONE.has(item['lifecycle-state']))
  const find = (args, displayName, parent) => list(args, parent).find((item) => item['display-name'] === displayName)
  const create = (what, args, plannedValue = {}) => {
    actions.push(`create ${what}`)
    return apply ? call(args) : { id: `<${what}>`, ...plannedValue }
  }

  const label = (suffix) => `${name}-${suffix}`
  const common = ['--compartment-id', compartment]

  const vcn =
    find(['network', 'vcn', 'list', ...common], label('vcn')) ??
    create('vcn', [
      'network',
      'vcn',
      'create',
      ...common,
      '--cidr-block',
      VCN_CIDR,
      '--display-name',
      label('vcn'),
      '--wait-for-state',
      'AVAILABLE'
    ])

  const gateway =
    find(['network', 'internet-gateway', 'list', ...common, '--vcn-id', vcn.id], label('igw'), vcn.id) ??
    create('internet gateway', [
      'network',
      'internet-gateway',
      'create',
      ...common,
      '--vcn-id',
      vcn.id,
      '--is-enabled',
      'true',
      '--display-name',
      label('igw'),
      '--wait-for-state',
      'AVAILABLE'
    ])

  const routeRule = { destination: ANYWHERE, destinationType: 'CIDR_BLOCK', networkEntityId: gateway.id }
  if (planned(vcn.id)) {
    actions.push('route 0.0.0.0/0 of the default route table to the internet gateway')
  } else {
    const table = call(['network', 'route-table', 'get', '--rt-id', vcn['default-route-table-id']])
    const rules = table['route-rules'] ?? []
    if (!rules.some((rule) => rule.destination === ANYWHERE)) {
      actions.push('route 0.0.0.0/0 of the default route table to the internet gateway')
      if (apply) {
        call([
          'network',
          'route-table',
          'update',
          '--rt-id',
          table.id,
          '--route-rules',
          JSON.stringify([...rules, routeRule]),
          '--force'
        ])
      }
    }
  }

  const ssh = [
    { protocol: '6', source: ANYWHERE, isStateless: false, tcpOptions: { destinationPortRange: { min: 22, max: 22 } } }
  ]
  const egress = [{ protocol: 'all', destination: ANYWHERE, isStateless: false }]
  const securityList =
    find(['network', 'security-list', 'list', ...common, '--vcn-id', vcn.id], label('ssh-only'), vcn.id) ??
    create('security list (port 22 only)', [
      'network',
      'security-list',
      'create',
      ...common,
      '--vcn-id',
      vcn.id,
      '--display-name',
      label('ssh-only'),
      '--ingress-security-rules',
      JSON.stringify(ssh),
      '--egress-security-rules',
      JSON.stringify(egress)
    ])

  const subnet =
    find(['network', 'subnet', 'list', ...common, '--vcn-id', vcn.id], label('subnet'), vcn.id) ??
    create('public subnet', [
      'network',
      'subnet',
      'create',
      ...common,
      '--vcn-id',
      vcn.id,
      '--cidr-block',
      SUBNET_CIDR,
      '--display-name',
      label('subnet'),
      '--security-list-ids',
      JSON.stringify([securityList.id]),
      '--route-table-id',
      vcn['default-route-table-id'] ?? '<default route table>',
      '--prohibit-public-ip-on-vnic',
      'false',
      '--wait-for-state',
      'AVAILABLE'
    ])

  const instance = find(['compute', 'instance', 'list', ...common], label('vm')) ?? launch()

  function launch() {
    const domains = (call(['iam', 'availability-domain', 'list', ...common]) ?? []).map((domain) => domain.name)
    const [shape, system, version] = [options.shape, 'Canonical Ubuntu', '24.04']
    const image = call([
      'compute',
      'image',
      'list',
      ...common,
      '--operating-system',
      system,
      '--operating-system-version',
      version,
      '--shape',
      shape,
      '--sort-by',
      'TIMECREATED',
      '--sort-order',
      'DESC',
      '--limit',
      '1'
    ])?.[0]
    if (!image) {
      throw new ProvisionError(`no ${system} ${version} image for ${shape}`)
    }
    const args = (domain) => [
      'compute',
      'instance',
      'launch',
      ...common,
      '--availability-domain',
      domain,
      '--shape',
      shape,
      '--image-id',
      image.id,
      '--subnet-id',
      subnet.id,
      '--display-name',
      label('vm'),
      '--assign-public-ip',
      'false',
      '--ssh-authorized-keys-file',
      options.sshPublicKey,
      '--wait-for-state',
      'RUNNING',
      ...(FREE_SHAPES[shape].flexible
        ? ['--shape-config', JSON.stringify({ ocpus: options.ocpus, memoryInGBs: options.memoryGb })]
        : [])
    ]
    actions.push(`create instance ${shape} (tries the availability domains in turn: ${domains.join(', ')})`)
    if (!apply) {
      return { id: '<instance>' }
    }
    for (const domain of domains) {
      const { status, stdout, stderr } = oci(args(domain))
      if (status === 0) {
        return JSON.parse(stdout).data
      }
      if (!CAPACITY_ANSWER.test(stderr + stdout)) {
        throw new ProvisionError(`oci compute instance launch failed: ${(stderr || stdout).trim()}`)
      }
    }
    throw new ProvisionError(
      `out of host capacity in every availability domain (${domains.join(', ')}); run again later`
    )
  }

  const reserved = list([
    'network',
    'public-ip',
    'list',
    ...common,
    '--scope',
    'REGION',
    '--lifetime',
    'RESERVED'
  ]).find((ip) => ip['display-name'] === label('ip'))
  const publicIp =
    reserved ??
    create(
      'reserved public IP',
      ['network', 'public-ip', 'create', ...common, '--lifetime', 'RESERVED', '--display-name', label('ip')],
      { 'ip-address': '<new>' }
    )
  if (!publicIp['assigned-entity-id']) {
    actions.push('attach the reserved public IP to the instance')
    if (apply) {
      const vnic = call(['compute', 'instance', 'list-vnics', '--instance-id', instance.id])[0]
      const privateIp = call(['network', 'private-ip', 'list', '--vnic-id', vnic.id])[0]
      call(['network', 'public-ip', 'update', '--public-ip-id', publicIp.id, '--private-ip-id', privateIp.id])
    }
  }

  return {
    actions,
    ids: {
      vcn: vcn.id,
      internetGateway: gateway.id,
      securityList: securityList.id,
      subnet: subnet.id,
      instance: instance.id,
      publicIp: publicIp.id
    },
    publicIp: publicIp['ip-address']
  }
}

function main() {
  try {
    const options = parseArguments(process.argv.slice(2), process.env)
    const result = provision(ociRunner(options.profile), options)
    const verb = options.apply ? 'Done' : 'Plan (nothing changed; run again with --apply after you confirm it)'
    process.stdout.write(`${verb}:\n`)
    process.stdout.write(
      result.actions.length === 0
        ? '  nothing to create: everything exists\n'
        : result.actions.map((action) => `  - ${action}\n`).join('')
    )
    process.stdout.write(JSON.stringify({ ids: result.ids, publicIp: result.publicIp }, null, 2) + '\n')
  } catch (error) {
    if (error instanceof ProvisionError) {
      process.stderr.write(`provision-oci: ${error.message}\n`)
      process.exit(1)
    }
    throw error
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
