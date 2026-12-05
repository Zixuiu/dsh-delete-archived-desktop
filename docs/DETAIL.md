# Delete all archived

Lists every archived conversation in the current DSH profile and permanently deletes all of them at once.

## What it does

Archiving a conversation in DSH only sets a flag in the Workspace registry — the conversation's log and attachments stay on disk and keep taking up space. This plugin gives you one entry that clears the whole archived set.

The sidebar footer gains a **Delete all archived** button. Clicking it opens a confirmation dialog that lists every archived conversation — title, relative time, and whether its files are still on disk — together with a count. **Delete all N** acts on exactly the list you were shown:

1. The conversation's artifact directory is removed from disk, which deletes the session log together with that session's attachments.
2. The id is dropped from the Workspace archive set, so no listing shows it again.

The two steps run per conversation and each result is reported, so one failure does not abort the rest. The dialog closes with a summary count and names the first failure when any occurred.

## Usage

Open the sidebar and click **Delete all archived** in the footer. Confirm in the dialog.

## Limitations

- **Deletion is permanent.** The dialog is the only confirmation step; there is no undo and no trash.
- Archiving only sets a flag, so this plugin is the only thing that reclaims the disk space.
- Ids in the archive set whose log already disappeared are listed as *Log already gone*; the plugin can only drop those entries, and it still does.
- A conversation whose id names no stored session is reported as a failure rather than silently skipped.
- While a run is in progress the dialog cannot be dismissed.
