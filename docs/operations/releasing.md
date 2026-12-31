[← README](../../README.md)

# Releasing

How a version of news-bot is cut. The rules are the Git rules of the [entry file](../../AGENTS.md) (release and hotfix
branches, merge commits, the owner's approval of each merge, or that of a flow the owner started at the level its settings give the cut); this guide is the order of the steps.

1. Branch `release/<x.y.z>` from the integration branch (a hotfix: `hotfix/<x.y.z>` from the production branch).
2. Run `harness release --dry-run`, then `harness release`: it sets the version of the version files and moves the changelog fragments into
   the [changelog](../../CHANGELOG.md) under the version.
3. Run `npm run docs:check`, `npm run lint` and `npm run test:coverage`, commit, and open the pull request into the production
   branch; after it is merged, merge the production branch back into the integration branch by a second pull request.
4. Tag the merge commit on the production branch `v<x.y.z>`; the host's release workflow publishes the changelog section of the version.
5. The merge into the production branch (`main`) starts the workflow **Deploy**, which deploys the service to its server
   ([its guide](./service-deployment.md)); check that its run ends green. The bot of `0.1.1` is not touched by a release: it is updated only by
   hand ([deployment guide, section 7](./deployment.md#7-updating)). A version that needs a new variable has it in the GitHub environment `production` before the merge.

## The migration note and going back

A migration note of a version says, under "How to go back", whether the service may return to the version before once a bot was saved by this
one. The rule of the stored settings of a bot (I-179):

- **A field that the new version adds, with a default, is safe to go back from.** The older version reads a stored row through the same schema as
  a request, but leaves out a field it does not know and logs it (`readStoredConfiguration` in `packages/contracts`); the check of what a user
  sends stays strict. The bot goes on. The next save by the older version drops the field, so the settings written again after returning to the
  newer version start from the field's default: the note says so.
- **A value that the new version adds to a field the old one knows (a language, a kind of source, a state, a new rule of a value) is not.** The
  older version cannot read that bot: it is left out of the schedules, the retention and the runs, the admins are told once in the alarm chat,
  its page says that the settings cannot be read, and nothing overwrites them. The note lists each such change, so that the people who go back
  know which bots wait.
- **A change that removes or renames a field, or makes one required**, is such a change too: it is no part of a release that may be gone back from,
  unless the note says how.
