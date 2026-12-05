// dsh-delete-archived-desktop — browser half.
//
// Loaded by dsh-client-modules at /plugins/dsh-delete-archived-desktop/client.js
// and executed through the vendored cordis Loader's lazy-CJS module table. The
// registered id MUST be the package name.
//
// Feature: a "Delete all archived" entry in the sidebar footer. Clicking it asks
// the Host for every archived conversation and shows them as a preview;
// confirming permanently deletes each one — its log and attachments on disk, and
// its entry in the Workspace archive set.
//
// The list is a Host read because the browser cannot see the archive set or the
// stored logs. It is loaded when the dialog opens, so the set the user confirms
// is the set the action deletes.
//
// Contract notes (verified against the installed DSH and against the working
// dsh-continue-all plugin in this profile):
//   * the browser half returns the OBJECT form and exports `apply`; the runner
//     calls `plugin.apply(guarded(ctx), config)` and nothing else;
//   * `inject` declares every service the plugin reads off ctx, because the
//     guard facade withholds an undeclared service;
//   * `options.locale` makes the renderer hand the component its `t` translate
//     function — the plugin does not bind its own;
//   * dialog state lives in an observable snapshot store, because a plain object
//     cannot re-render a mounted component;
//   * the dialog is a `primitives.Modal`; colours come from `--dsw-alias-*`
//     theme tokens only.

window.__ModuleLoader__.load({
	id: 'dsh-delete-archived-desktop',
	factory: (require) => {
		var module = { exports: {} }
		var exports = module.exports
		Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

		const jsx = require('react/jsx-runtime').jsx
		const jsxs = require('react/jsx-runtime').jsxs
		const Fragment = require('react/jsx-runtime').Fragment
		const clientStore = require('@deepseek-ai/dsh-client-store')
		const primitives = require('@deepseek-ai/dsh-client-ui-primitives')

		/** Dictionary namespace owned by this plugin. */
		const NS = 'dsh-delete-archived-desktop'

		/**
		 * Host routes on the shared authenticated API channel.
		 *
		 * The browser-relative form is required: the page may be served under a
		 * path prefix, so `/api/x` on the Host is `api/x` in the browser.
		 */
		const LIST_URL = 'api/delete-archived/list'
		const DELETE_URL = 'api/delete-archived/delete'

		/** Style element id, so the stylesheet is injected once. */
		const STYLE_ID = 'dsh-delete-archived-desktop-style'

		/** The plugin's own styles, built on the host theme tokens. */
		const CSS = [
			'.dda-root{display:flex;flex-direction:column;gap:12px}',
			'.dda-status{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5}',
			'.dda-error{color:var(--dsw-alias-label-error,var(--dsw-alias-label-primary));font-size:13px;line-height:1.5}',
			'.dda-warning{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;',
			'background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);',
			'border-radius:var(--dsw-radius-md);padding:10px 12px}',
			'.dda-list{display:flex;flex-direction:column;gap:2px;max-height:320px;overflow-y:auto;',
			'border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);',
			'background:var(--dsw-alias-bg-layer-1)}',
			'.dda-row{display:flex;align-items:center;gap:10px;padding:8px 12px;min-width:0}',
			'.dda-row+.dda-row{border-top:1px solid var(--dsw-alias-border-l3)}',
			'.dda-row-icon{flex:none;display:inline-flex;color:var(--dsw-alias-label-tertiary)}',
			'.dda-row-body{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
			'.dda-row-title{font-size:13px;color:var(--dsw-alias-label-primary);',
			'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.dda-row-meta{font-size:11px;color:var(--dsw-alias-label-tertiary);',
			'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.dda-button{display:inline-flex;align-items:center;justify-content:center;align-self:center;flex:none;',
			'box-sizing:border-box;width:32px;height:32px;margin:0;padding:0;border:none;',
			'border-radius:12px;background:transparent;color:var(--dsw-alias-label-secondary);',
			'cursor:pointer;overflow:hidden}',
			'@media (hover:hover){.dda-button:hover{background:var(--dsw-alias-interactive-bg-hover);',
			'color:var(--dsw-alias-label-primary)}}',
			'.dda-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
			'.dda-button-icon{flex:none}',
		].join('')

		/** Inject the plugin stylesheet once. */
		function ensureStyles() {
			if (typeof document === 'undefined') return
			if (document.getElementById(STYLE_ID) !== null) return
			const style = document.createElement('style')
			style.id = STYLE_ID
			style.textContent = CSS
			document.head.appendChild(style)
		}

		/** Dictionary set, one entry per supported locale. */
		const zh = {
			'button.title': '删除全部归档',
			'dialog.title': '删除全部归档',
			'dialog.description': '以下归档对话将被永久删除，不可恢复。',
			'dialog.warning': '这会删除磁盘上的会话日志与附件，并从归档列表中移除。操作不可撤销。',
			'dialog.loading': '正在读取归档对话…',
			'dialog.empty': '没有已归档的对话。',
			'dialog.list': '归档对话列表',
			'dialog.count': '共 {n} 个已归档对话',
			'dialog.untitled': '未命名对话',
			'dialog.noArtifact': '日志已不存在',
			'dialog.confirm': '确认删除',
			'dialog.confirmAll': '确认删除全部 {n} 个',
			'dialog.cancel': '取消',
			'dialog.close': '关闭',
			'dialog.deleting': '正在删除…',
			'dialog.done': '已删除 {n} 个对话。',
			'dialog.partial': '删除 {ok} 个，失败 {failed} 个。',
			'dialog.failedNote': '首个失败原因：{error}',
			'dialog.error': '操作失败：{error}',
			'time.now': '刚刚',
			'time.minutes': '{n} 分钟前',
			'time.hours': '{n} 小时前',
			'time.days': '{n} 天前',
			'time.months': '{n} 个月前',
			'time.years': '{n} 年前',
		}

		const en = {
			'button.title': 'Delete all archived',
			'dialog.title': 'Delete all archived',
			'dialog.description': 'These archived conversations will be permanently deleted.',
			'dialog.warning': 'This removes the session logs and attachments from disk and drops them from the archive list. It cannot be undone.',
			'dialog.loading': 'Loading archived conversations…',
			'dialog.empty': 'No archived conversations.',
			'dialog.list': 'Archived conversations',
			'dialog.count': '{n} archived conversations',
			'dialog.untitled': 'Untitled conversation',
			'dialog.noArtifact': 'Log already gone',
			'dialog.confirm': 'Delete',
			'dialog.confirmAll': 'Delete all {n}',
			'dialog.cancel': 'Cancel',
			'dialog.close': 'Close',
			'dialog.deleting': 'Deleting…',
			'dialog.done': 'Deleted {n} conversations.',
			'dialog.partial': 'Deleted {ok}, {failed} failed.',
			'dialog.failedNote': 'First failure: {error}',
			'dialog.error': 'Failed: {error}',
			'time.now': 'just now',
			'time.minutes': '{n} minutes ago',
			'time.hours': '{n} hours ago',
			'time.days': '{n} days ago',
			'time.months': '{n} months ago',
			'time.years': '{n} years ago',
		}

		/** The dialog's whole state, in one observable snapshot. */
		const CLOSED = {
			open: false,
			phase: 'idle',
			items: [],
			ok: 0,
			failed: 0,
			firstError: '',
			error: '',
		}

		/** The observable store the mounted dialog subscribes to. */
		const dialog = clientStore.createSnapshotStore(CLOSED)

		/** Reset the dialog to its opening state and show it. */
		function begin() {
			dialog.set({ ...CLOSED, open: true, phase: 'loading' })
			void loadArchived()
		}

		/** Dismiss the dialog without acting. */
		function dismiss() {
			if (dialog.getSnapshot().phase === 'deleting') return
			dialog.set(CLOSED)
		}

		/** Ask the Host which conversations are archived. */
		async function loadArchived() {
			try {
				const response = await fetch(LIST_URL, { method: 'POST' })
				if (!response.ok) throw new Error('list request failed')
				const body = await response.json()
				if (body?.ok !== true || !Array.isArray(body.items)) throw new Error('list response invalid')
				dialog.set({
					...CLOSED,
					open: true,
					phase: body.items.length === 0 ? 'empty' : 'idle',
					items: body.items,
				})
			} catch (error) {
				console.error('Delete archived: list failed', error)
				dialog.set({ ...CLOSED, open: true, phase: 'error', error: String(error?.message ?? error) })
			}
		}

		/** Delete every conversation the dialog listed. */
		async function run() {
			const snapshot = dialog.getSnapshot()
			if (snapshot.phase !== 'idle') return
			if (snapshot.items.length === 0) {
				dialog.set({ ...snapshot, phase: 'empty' })
				return
			}
			dialog.set({ ...snapshot, phase: 'deleting', ok: 0, failed: 0, firstError: '' })
			try {
				const response = await fetch(DELETE_URL, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({}),
				})
				if (!response.ok) throw new Error('delete request failed')
				const body = await response.json()
				if (body?.ok !== true) throw new Error(body?.error ?? 'delete response invalid')
				const firstFailure = Array.isArray(body.results)
					? body.results.find((result) => result?.ok !== true)
					: undefined
				dialog.set({
					...CLOSED,
					open: true,
					phase: 'done',
					ok: body.deleted ?? 0,
					failed: body.failed ?? 0,
					firstError: typeof firstFailure?.error === 'string' ? firstFailure.error : '',
				})
			} catch (error) {
				console.error('Delete archived: delete failed', error)
				dialog.set({ ...dialog.getSnapshot(), phase: 'error', error: String(error?.message ?? error) })
			}
		}

		/**
		 * Format a timestamp with the shared relative-time buckets.
		 *
		 * @param ts - the epoch milliseconds to describe.
		 * @param t - the locale translate function.
		 * @returns the localized relative time, or an empty string.
		 */
		function formatTime(ts, t) {
			if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return ''
			const { unit, n } = primitives.relativeTime(ts, Date.now())
			return unit === 'now' ? t('time.now') : t(`time.${unit}`, { n })
		}

		/** One archived conversation in the confirmation list. */
		function ArchivedRow({ item, t }) {
			const title = item.title !== '' ? item.title : t('dialog.untitled')
			const meta = [formatTime(item.createdAt, t), item.hasArtifact ? '' : t('dialog.noArtifact')]
				.filter((part) => part !== '')
				.join(' · ')
			return jsxs('div', {
				className: 'dda-row',
				children: [
					jsx('span', {
						className: 'dda-row-icon',
						children: jsx(primitives.IconArchiveOutlineRegular, { size: 16 }),
					}),
					jsxs('div', {
						className: 'dda-row-body',
						children: [
							jsx('div', { className: 'dda-row-title', title, children: title }),
							meta === ''
								? null
								: jsx('div', { className: 'dda-row-meta', children: meta }),
						],
					}),
				],
			})
		}

		/** The confirmation dialog. */
		function DeleteArchivedDialog(props) {
			const snapshot = props.useDialog((state) => state)
			const t = props.t
			const phase = snapshot.phase
			const busy = phase === 'deleting'
			const count = snapshot.items.length

			const description =
				phase === 'empty'
					? t('dialog.empty')
					: phase === 'done'
						? snapshot.failed > 0
							? t('dialog.partial', { ok: snapshot.ok, failed: snapshot.failed })
							: t('dialog.done', { n: snapshot.ok })
						: t('dialog.description')

			const footer =
				phase === 'idle' && count > 0
					? jsxs(Fragment, {
							children: [
								jsx(primitives.Button, {
									variant: 'outline',
									onClick: dismiss,
									children: t('dialog.cancel'),
								}),
								jsx(primitives.Button, {
									variant: 'primary',
									onClick: () => {
										void run()
									},
									children: t('dialog.confirmAll', { n: count }),
								}),
							],
						})
					: jsx(primitives.Button, {
							variant: 'outline',
							onClick: dismiss,
							children: t('dialog.close'),
						})

			return jsx(primitives.Modal, {
				open: snapshot.open,
				onClose: () => {
					if (!busy) dismiss()
				},
				title: t('dialog.title'),
				closeLabel: t('dialog.close'),
				description,
				footer,
				children: jsxs('div', {
					className: 'dda-root',
					children: [
						phase === 'idle' &&
							jsx('div', {
								className: 'dda-warning',
								children: t('dialog.warning'),
							}),
						(phase === 'idle' || phase === 'deleting') &&
							count > 0 &&
							jsx('div', {
								className: 'dda-status',
								children: busy
									? t('dialog.deleting')
									: t('dialog.count', { n: count }),
							}),
						phase === 'loading' &&
							jsx('div', { className: 'dda-status', role: 'status', children: t('dialog.loading') }),
						phase === 'deleting' &&
							jsx('div', { className: 'dda-status', role: 'status', children: t('dialog.deleting') }),
						(phase === 'idle' || phase === 'deleting') &&
							count > 0 &&
							jsx('div', {
								className: 'dda-list',
								'aria-label': t('dialog.list'),
								children: snapshot.items.map((item) =>
									jsx(ArchivedRow, { item, t }, item.sessionId),
								),
							}),
						phase === 'done' &&
							snapshot.failed > 0 &&
							snapshot.firstError !== '' &&
							jsx('div', {
								className: 'dda-error',
								role: 'alert',
								children: t('dialog.failedNote', { error: snapshot.firstError }),
							}),
						phase === 'error' &&
							jsx('div', {
								className: 'dda-error',
								role: 'alert',
								children: t('dialog.error', { error: snapshot.error }),
							}),
					],
				}),
			})
		}

		/**
		 * The sidebar-footer action.
		 *
		 * The entry is icon-only in both column shapes: the owner may hand over
		 * `wide`, but the entry never renders a text label, so it stays a 32px
		 * square of the same weight as the host's own footer icons and the name
		 * lives in the tooltip and the accessible label only.
		 */
		function DeleteArchivedButton(props) {
			const title = props.t('button.title')
			return jsx(primitives.Tooltip, {
				label: title,
				delayMs: 500,
				children: jsx('button', {
					type: 'button',
					className: 'dda-button',
					'aria-label': title,
					title,
					onClick: () => {
						begin()
					},
					children: jsx(primitives.IconTrashOutlineRegular, {
						size: 18,
						className: 'dda-button-icon',
						'aria-hidden': true,
					}),
				}),
			})
		}

		/** Services this browser half reads off the guarded ctx. */
		exports.inject = ['slots', 'locale']

		/**
		 * Register dictionaries, styles, the footer entry, and its overlay.
		 *
		 * @param c - client root context.
		 */
		exports.apply = (c) => {
			c.effect(() => c.locale.register(NS, { en, zh }), 'delete-archived: dictionaries')
			c.effect(() => ensureStyles(), 'delete-archived: styles')

			c.slots.inject('sidebar.footer.action', () =>
				c.slots.register(
					{
						name: 'sidebar.footer.action',
						id: 'delete-archived',
						order: 160,
						locale: NS,
					},
					DeleteArchivedButton,
				),
			)

			c.slots.inject('shell.overlay', () =>
				c.slots.register(
					{
						name: 'shell.overlay',
						id: 'delete-archived-dialog',
						locale: NS,
						inject: () => ({ hooks: { dialog } }),
					},
					DeleteArchivedDialog,
				),
			)
		}

		return module.exports
	},
})
