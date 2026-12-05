/**
 * Read-only integration check for dsh-delete-archived-desktop.
 *
 * Mounts the Host half against REAL data read from this machine:
 *   - the real Workspace archive set (workspace.json)
 *   - a real directory walk of ~/.dsh/sessions, shaped like
 *     sessionPersistence.list() returns it
 *
 * It does NOT delete anything: the delete route is exercised against a
 * temporary throwaway session root so the fs.rm path is proven without
 * touching the user's conversations.
 */
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'

const HOME = process.env.USERPROFILE ?? process.env.HOME
const SESSIONS_ROOT = join(HOME, '.dsh', 'sessions')
const WORKSPACE = join(HOME, '.dsh', 'storages', 'workspace.json')

/** Encode a session id exactly like the jsonl backend does. */
function encodeSegment(raw) {
	if (raw === '.') return '~002E'
	if (raw === '..') return '~002E~002E'
	let out = ''
	for (let i = 0; i < raw.length; i++) {
		const ch = String.fromCharCode(raw.charCodeAt(i))
		if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) out += ch
		else out += '~' + raw.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')
	}
	return out
}

/** Walk the real session root into list()-shaped snapshots. */
function realSnapshots(root) {
	const snapshots = []
	const stack = [root]
	while (stack.length > 0) {
		const dir = stack.pop()
		let entries
		try {
			entries = require('node:fs').readdirSync(dir, { withFileTypes: true })
		} catch {
			continue
		}
		for (const entry of entries) {
			const path = join(dir, entry.name)
			if (entry.isDirectory()) {
				stack.push(path)
				continue
			}
			// Artifact files are the format generation logs.
			if (!/^session\.v\d+\.jsonl/.test(entry.name)) continue
			const sessionDir = dirname(path)
			const id = sessionDir.slice(sessionDir.lastIndexOf('\\') + 1)
			snapshots.push({
				header: { id, cwd: '' },
				location: { kind: 'jsonl', path },
			})
		}
	}
	return snapshots
}

import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

const archivedIds = JSON.parse(readFileSync(WORKSPACE, 'utf8')).global.archivedSessionIds
const snapshots = realSnapshots(SESSIONS_ROOT)

/** Captured route handlers from the Host half. */
const routes = new Map()

const ctx = {
	effect(fn, _label) {
		return fn()
	},
	connection: {
		fetch: {
			register(spec) {
				routes.set(spec.path, spec.fetch)
				return () => {}
			},
		},
	},
	workspaceRegistry: {
		archivedSessionIds: [...archivedIds],
		async unarchiveSession(id) {
			this.archivedSessionIds = this.archivedSessionIds.filter((entry) => entry !== id)
		},
	},
	sessionPersistence: {
		async list() {
			return snapshots
		},
	},
}

const mod = await import('file:///D:/dsh会话/ALK2/plugins/dsh-delete-archived-desktop/lib/index.js')
mod.apply(ctx, {})

let failures = 0
const check = (label, ok, detail = '') => {
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail === '' ? '' : '  ' + detail}`)
	if (!ok) failures += 1
}

check('both routes registered', routes.size === 2, [...routes.keys()].join(', '))

// --- list route -----------------------------------------------------------
const listResponse = await routes.get('/api/delete-archived/list')(new Request('http://x/', { method: 'POST' }))
const listBody = await listResponse.json()
check('list ok', listBody.ok === true)
// The list intentionally drops archived ids whose log is gone, so compare
// against the number of archived ids that still have a snapshot on disk.
const liveArchivedCount = archivedIds.filter((id) => snapshots.some((s) => String(s?.header?.id) === String(id))).length
check('list reports only live archives', listBody.archived === liveArchivedCount, `${listBody.archived} vs ${liveArchivedCount}`)
check('list returns one row per live archive', listBody.items.length === liveArchivedCount, `${listBody.items.length}`)

const onDisk = listBody.items.filter((item) => item.hasArtifact)
const missing = listBody.items.filter((item) => !item.hasArtifact)
check(
	'rows with artifacts point at a real file',
	onDisk.every((item) => existsSync(item.artifactPath)),
	`${onDisk.length} with files`,
)
check(
	'artifact paths are inside the session root',
	onDisk.every((item) => item.artifactPath.toLowerCase().startsWith(SESSIONS_ROOT.toLowerCase())),
)
check(
	'stale ids without artifacts are filtered out',
	missing.length === 0,
	missing.map((item) => item.sessionId.slice(-6)).join(','),
)

// --- delete route against a throwaway root --------------------------------
const sandbox = mkdtempSync(join(tmpdir(), 'dda-check-'))
const sandboxSession = join(sandbox, '--tmp-proj--', encodeSegment('session-aaa'))
mkdirSync(sandboxSession, { recursive: true })
const sandboxLog = join(sandboxSession, 'session.v4.jsonl.zstd')
writeFileSync(sandboxLog, 'x')

const deletable = {
	header: { id: 'session-aaa', cwd: 'C:\\tmp\\proj' },
	location: { kind: 'jsonl', path: sandboxLog },
}
ctx.sessionPersistence.list = async () => [deletable]
ctx.workspaceRegistry.archivedSessionIds = ['session-aaa']

const deleteResponse = await routes.get('/api/delete-archived/delete')(
	new Request('http://x/', { method: 'POST', body: JSON.stringify({}) }),
)
const deleteBody = await deleteResponse.json()
check('delete ok', deleteBody.ok === true)
check('delete reports one deletion', deleteBody.deleted === 1, JSON.stringify(deleteBody.results))
check('artifact directory removed from disk', !existsSync(sandboxSession))
// We deliberately never call unarchiveSession (that would RESTORE the session
// to the workspace), so the id stays in the archive set; listArchived filters
// it out because its artifact is gone.
check('archive entry retained (no unarchive)', ctx.workspaceRegistry.archivedSessionIds.length === 1)

const emptyResponse = await routes.get('/api/delete-archived/list')(new Request('http://x/', { method: 'POST' }))
const emptyBody = await emptyResponse.json()
check('list is empty after deletion', emptyBody.items.length === 0 && emptyBody.archived === 0)

rmSync(sandbox, { recursive: true, force: true })

console.log(failures === 0 ? '\nRESULT: all checks passed' : `\nRESULT: ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
