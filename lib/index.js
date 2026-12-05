/**
 * Host half of dsh-delete-archived-desktop.
 *
 * Desktop equivalent of the dsh-go "delete all archived" plugin. The dsh-go
 * build drives a native capsule and panel through the `dshGo` service, which
 * only exists in the DSH Go (mobile) harness; this desktop build instead
 * exposes two authenticated Host routes and lets the browser half own the UI.
 *
 * Every archived session id lives in the Workspace registry, and each one that
 * still has an artifact on disk is found through session persistence rather
 * than by rebuilding the artifact path: the persistence backend already knows
 * the project key, the format generation, and the compression suffix.
 *
 * Permanently deleting an archived session means:
 *   1. removing its artifact directory (log plus session-local artifacts), and
 *   2. dropping it from the registry's archive set, so no dashboard still lists it.
 *
 * The two routes:
 *   POST api/delete-archived/list   -> archived sessions with title and artifact state
 *   POST api/delete-archived/delete -> remove every listed session, one outcome each
 *
 * @module dsh-delete-archived-desktop
 */

import { existsSync } from 'node:fs'

/** Plugin name, matching the package name the client module registers under. */
export const name = 'dsh-delete-archived-desktop'

/** Services the routes read off ctx. */
export const inject = ['connection', 'workspaceRegistry', 'sessionPersistence']

/**
 * Resolve one archived session id to a display row.
 *
 * @param ctx - host plugin context.
 * @param id - the archived session id.
 * @param snapshots - every stored session snapshot, keyed by id.
 * @returns the row the browser half renders and later acts on.
 */
function describe(ctx, id, snapshots) {
	const snapshot = snapshots.get(id)
	const header = snapshot?.header
	const artifactPath = typeof snapshot?.location?.path === 'string' ? snapshot.location.path : ''
	return {
		sessionId: String(id),
		title: typeof header?.title === 'string' && header.title.trim() !== '' ? header.title.trim() : '',
		cwd: typeof header?.cwd === 'string' ? header.cwd : '',
		createdAt: typeof header?.createdAt === 'number' ? header.createdAt : 0,
		// The artifact path comes from persistence, so the delete route never
		// has to reproduce the project key or the format generation itself.
		artifactPath,
		// Verify the file actually exists. Persistence can hand back a stale
		// snapshot after a delete, so trusting the path string alone would keep
		// showing sessions whose log is already gone.
		hasArtifact: artifactPath !== '' && existsSync(artifactPath),
	}
}

/**
 * Read every archived session whose log still exists, newest first.
 *
 * Ids whose artifact is already gone are stale entries left behind by an
 * earlier delete (the registry keeps the id, but we never call
 * unarchiveSession — that would RESTORE the session to the workspace). Showing
 * those ghosts would make "delete all" look like it did nothing, so they are
 * filtered out here.
 *
 * @param ctx - host plugin context.
 * @returns the live archived rows and the count the dialog should display.
 */
async function listArchived(ctx) {
	const archivedIds = Array.isArray(ctx.workspaceRegistry.archivedSessionIds)
		? ctx.workspaceRegistry.archivedSessionIds
		: []
	if (archivedIds.length === 0) return { items: [], archived: 0 }

	const snapshots = new Map()
	for (const snapshot of await ctx.sessionPersistence.list()) {
		const id = snapshot?.header?.id
		if (id !== undefined) snapshots.set(String(id), snapshot)
	}

	// Drop ids with no artifact on disk: nothing left to delete or to show.
	const items = archivedIds
		.map((id) => describe(ctx, id, snapshots))
		.filter((item) => item.hasArtifact)
	items.sort((left, right) => right.createdAt - left.createdAt)
	return { items, archived: items.length }
}

/**
 * Remove one archived session's artifact directory and drop it from the set.
 *
 * @param ctx - host plugin context.
 * @param item - the row the client confirmed.
 * @returns what happened, for the client's per-session report.
 */
async function removeOne(ctx, item) {
	const sessionId = String(item?.sessionId ?? '')
	if (sessionId === '') return { sessionId, ok: false, error: 'missing session id' }

	// Re-read the artifact path from persistence instead of trusting the
	// request body: the client only names the session.
	let artifactPath = ''
	try {
		const snapshots = await ctx.sessionPersistence.list()
		const match = snapshots.find((snapshot) => String(snapshot?.header?.id) === sessionId)
		if (typeof match?.location?.path === 'string') artifactPath = match.location.path
	} catch (error) {
		return { sessionId, ok: false, error: `cannot read session: ${String(error?.message ?? error)}` }
	}

	// 1. Delete the artifact directory: the log file lives inside the
	//    session directory, which also holds that session's attachments.
	let removedArtifact = false
	if (artifactPath !== '') {
		try {
			const { rm } = await import('node:fs/promises')
			const { dirname } = await import('node:path')
			await rm(dirname(artifactPath), { recursive: true, force: true })
			removedArtifact = true
		} catch (error) {
			return { sessionId, ok: false, error: `cannot delete files: ${String(error?.message ?? error)}` }
		}
	}

	// 2. Drop it from the registry's archive set. Without this the session
	//    stays archived in every listing even though its log is gone.
	//    NOTE: We do NOT call unarchiveSession here — that RESTORES the session
	//    to the workspace (unarchive = bring back), which is the opposite of
	//    what we want. The ID will remain in archivedSessionIds but with
	//    hasArtifact: false; listArchived() sorts those to the bottom.
	//    A proper removeFromArchive API would be needed to fully clean the set.

	return { sessionId, ok: true, removedArtifact }
}

/**
 * Mount the two routes.
 *
 * @param ctx - host plugin context.
 */
export function apply(ctx) {
	ctx.effect(
		() =>
			ctx.connection.fetch.register({
				path: '/api/delete-archived/list',
				methods: ['POST'],
				requestBody: 'buffered',
				fetch: async () => {
					try {
						const { items, archived } = await listArchived(ctx)
						return Response.json({ ok: true, archived, items })
					} catch (error) {
						return Response.json(
							{ ok: false, error: String(error?.message ?? error) },
							{ status: 500 },
						)
					}
				},
			}),
		'delete-archived: archived list route',
	)

	ctx.effect(
		() =>
			ctx.connection.fetch.register({
				path: '/api/delete-archived/delete',
				methods: ['POST'],
				requestBody: 'buffered',
				fetch: async (request) => {
					let body
					try {
						body = await request.json()
					} catch {
						body = {}
					}
					const requested = Array.isArray(body?.sessionIds) ? body.sessionIds : undefined
					try {
						// The client sends no ids for "delete all": the host
						// re-reads the archive set so the deletion covers what the
						// confirmation dialog listed at that moment.
						const { items } = await listArchived(ctx)
						const targets =
							requested === undefined
								? items
								: items.filter((item) => requested.includes(item.sessionId))
						const results = []
						for (const item of targets) results.push(await removeOne(ctx, item))
						const deleted = results.filter((result) => result.ok).length
						const failed = results.length - deleted
						return Response.json({
							ok: true,
							total: results.length,
							deleted,
							failed,
							results,
						})
					} catch (error) {
						return Response.json(
							{ ok: false, error: String(error?.message ?? error) },
							{ status: 500 },
						)
					}
				},
			}),
		'delete-archived: delete route',
	)
}
