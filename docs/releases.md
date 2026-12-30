# Releases

Supahand uses Release Please with one version for the whole desktop app. The [workflow](../.github/workflows/release-please.yml) uses the simple release type and passes the UTC date through `release-as`. For example, 2 January 2027 becomes `2027.1.2` in [version.txt](../version.txt) and `v2027.1.2` on GitHub. Unpadded numbers round-trip through the three-part version parser. The initial `0.0.0` is an unpublished placeholder.

## Prepare a release

Use Conventional Commits for changes on main. A squash title like `feat: add keyboard controls` or `fix: clear expired ink` puts the change in the release notes. A run with no releasable changes can legitimately produce no PR.

On a trusted checkout of main with Bash, Node.js 22+, npm and GitHub CLI signed in to github.com, run the following commands. The first previews the changes. The second opens or refreshes the single release PR under your account.

```sh
bash scripts/release-pr.sh
bash scripts/release-pr.sh --open
```

The script reads the version on remote main, so a stale checkout cannot propose the same date twice after a merge. It uses the same simple strategy and Release Please library version as the action. The first use may download the pinned CLI through npm.

## Review and publish

Review `CHANGELOG.md`, `version.txt`, the PR title and the diff against main. The date belongs to the proposal. Refresh an older PR before merging if you want today's date. Preserve the generated title, body, branch and `autorelease: pending` label.

Merging the release PR authorises the workflow to create a Git tag and a GitHub Release at the merge commit. Ordinary feature merges do not publish themselves. A second release waits until the next UTC date. Run the workflow again on main to retry a failed publication. Check the pending label, tag and existing GitHub Release before retrying. Never move a published tag.

No installers, signing, registry publishing or model weights are part of this workflow.

## Optional unattended proposals

The organisation restricts PR creation by the default Actions token. The maintainer command works with that policy. To enable automatic proposals on pushes to main and manual workflow runs, configure a repository secret named `RELEASE_PLEASE_TOKEN` with access only to this repository and write permissions for contents, pull requests and issues. Use a dedicated bot identity. The publication step always uses the job token. Keep credentials out of the checkout and logs.

## Check changes

Run `node --test scripts/calver.test.mjs`, `bash -n scripts/release-pr.sh` and `actionlint`. Keep the CLI version aligned with the [action's lockfile](https://github.com/googleapis/release-please-action/blob/v5.0.4/package-lock.json) when updating the pinned action.
