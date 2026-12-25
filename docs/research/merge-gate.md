# Research: blocking merges until the tests pass

Checked on 2026-12-25. Nothing here has been switched on. The workflow and settings below are **untested** drafts.

A "check" is the pass or fail mark GitHub puts on a pull request. A "ruleset" is GitHub's newer way of protecting a branch.

## What this means for us

1. **The plan works on our free, public, personal repo.** Use a ruleset with an empty bypass list, so it also applies to the owner.
2. **One limit on "no exceptions":** an admin can't skip the rule on a pull request, but can still edit or switch off the ruleset itself.
3. **Give the three jobs fixed, unique names** (`Logic tests`, `Browser tests`, `Database tests`). GitHub matches required checks by job name, so renaming a job later blocks every merge until the ruleset is updated.
4. **Run the tests on every pull request, with no path filters.** A filtered-out workflow leaves its check waiting for ever. A job skipped by an `if:` counts as a pass.
5. **Order matters:** merge the workflow, see all three checks pass, then switch on the ruleset.
6. **The rule on `main` is the only gate before the live site.** We found no Cloudflare setting that waits for GitHub's checks. The GitHub Pages workflow doesn't wait for tests either.
7. **Cloudflare preview sites use our real Supabase project.** The address is fixed in `js/app.js`. Treat a preview like a local copy: never test on a real Class.
8. **Still to decide:** whether a branch must be up to date with `main` before merging. We suggest yes (question 3).

## 1. Ruleset or classic branch protection?

Both are free for public repos ([rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets), [classic](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)).

| We need | Ruleset | Classic |
| --- | --- | --- |
| Pull request, zero approvals | Yes. The pull request ["doesn't necessarily have to be approved"](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-a-pull-request-before-merging) | Yes. The count [can be 0](https://docs.github.com/en/rest/branches/branch-protection) |
| Required checks | [Yes](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging) | [Yes](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging) |
| No force pushes or deletion | [Two rules](https://docs.github.com/en/rest/repos/rules#create-a-repository-ruleset): `non_fast_forward` and `deletion` | [Blocked by default](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) |
| Applies to admins | Only those on the [bypass list](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository#granting-bypass-permissions-for-your-branch-or-tag-ruleset) can skip it, so leave it empty | [Not by default](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#do-not-allow-bypassing-the-above-settings). Needs an extra setting |

**A ruleset fits better.** It can be [switched off without deleting it, and anyone who can read the repo can see it](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets#about-rulesets-and-protected-branches). If a classic rule already exists on `main`, [both apply](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets#about-rule-layering). On 2026-12-25 the repo had no classic rule on `main` and no rulesets.

Two side effects:

- People with admin access [can edit or delete the ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets).
- With force pushes blocked and no bypass, [nobody can rename or change the default branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#block-force-pushes) until the ruleset is changed.

### Request body (UNTESTED)

Field names come from [GitHub's API page](https://docs.github.com/en/rest/repos/rules#create-a-repository-ruleset). Save as `ruleset.json` outside the repo.

```json
{
  "name": "Tests must pass before merging to main",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [],
  "conditions": {
    "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] }
  },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "required_status_checks": [
          { "context": "Logic tests", "integration_id": 15368 },
          { "context": "Browser tests", "integration_id": 15368 },
          { "context": "Database tests", "integration_id": 15368 }
        ]
      }
    }
  ]
}
```

Run from the repo folder, as the owner:

```
gh api --method POST "repos/{owner}/{repo}/rulesets" --input ruleset.json
```

- `15368` is [GitHub Actions' own app number](https://api.github.com/apps/github-actions). It means a check with the same name from anywhere else doesn't count.
- `strict_required_status_checks_policy` is the "up to date" choice in question 3.

## 2. How required checks behave

- **Name:** for a workflow, the check is [the job name](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/troubleshooting-rules#troubleshooting-required-status-checks). The workflow's name, matrix and trigger are not considered.
- **Unique names:** the same job name in two workflows [can block merging](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches). Our only existing job is called `deploy`, so there is no clash.
- **Matrix jobs** (one job repeated with different settings): we don't need one. We did not confirm how GitHub names their checks.
- **Must it have run first?** GitHub says a required check [must have passed in the repo in the past seven days](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks). **Not confirmed:** whether the API refuses a name that hasn't run. Running the workflow first avoids the question.

| What happens | Result |
| --- | --- |
| Workflow skipped by a path or branch filter | [Check stays pending, merge blocked](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks#handling-skipped-but-required-checks) |
| `[skip ci]` in the latest commit message | [Same, until a new commit without it](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs) |
| Job skipped by an `if:` | [Counts as a pass](https://docs.github.com/en/pull-requests/reference/status-checks) |
| Pull request has a merge conflict | [Workflow doesn't run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) until the conflict is fixed |

## 3. "Require branches to be up to date before merging"

- **On:** the branch must contain the latest `main`. After one pull request merges, any other open one [must be updated and tested again](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging).
- **Off:** fewer test runs, but two changes that pass separately [can break `main` once combined](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging).

**Our suggestion: on.** Every merge goes straight to students, and three scripts replace each other's functions, so separate changes can clash without a merge conflict. For two people the cost is an [**Update branch**](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/keeping-your-pull-request-in-sync-with-the-base-branch) click and another test run, only when both have work open.

## 4. The workflow

- **Trigger:** use `pull_request`. It tests [the result of merging into `main`](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#how-the-merge-branch-affects-your-workflow). GitHub says to [avoid `pull_request_target`](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request_target) when running code from a pull request, because it can expose secrets and write access.
- **Permissions:** `contents: read` is enough. Anything not listed [is set to none](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions).
- **Outdated runs:** [`cancel-in-progress`](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) stops the old run when a new commit arrives. Only [the latest commit's checks count](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks#required-check-needs-to-succeed-against-the-latest-commit-sha).
- **Also on push to `main`?** Not needed with question 3 on, since the same combination was just tested. It would not hold back the deploy either. The one benefit is speed: a download cache saved by a pull request [can't be used by other pull requests](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache), but one saved on `main` can.
- **Versions:** [checkout v7](https://github.com/actions/checkout/releases/latest), [setup-node v7](https://github.com/actions/setup-node/releases/latest), [upload-artifact v7](https://github.com/actions/upload-artifact/releases/latest). Our deploy workflow still uses checkout v4. That can be updated separately.
- **Pinning:** GitHub advises [locking actions to an exact commit](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions). The draft uses version tags, as our deploy workflow does.
- **npm cache:** setup-node looks for the lockfile in the top folder, so ours need [`cache-dependency-path`](https://github.com/actions/setup-node#caching-global-packages-data).
- **Cost:** standard runners are [free for public repos](https://docs.github.com/en/billing/concepts/product-billing/github-actions).
- **Outside contributors:** a first-time contributor's run [waits for one of us to approve it](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#controlling-changes-from-forks-to-workflows-in-public-repositories).

### Draft workflow (UNTESTED)

```yaml
name: Tests

on:
  pull_request:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: tests-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  logic:
    name: Logic tests
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: node --test

  browser:
    name: Browser tests
    runs-on: ubuntu-latest
    timeout-minutes: 15
    defaults:
      run:
        working-directory: tests/browser
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: tests/browser/package-lock.json
      - run: npm ci
      - run: npx playwright install --with-deps --only-shell chromium
      - run: npx playwright test --workers=1 --forbid-only --reporter=list,html --trace=retain-on-failure
      - uses: actions/upload-artifact@v7
        if: ${{ failure() }}
        with:
          name: playwright-report
          path: tests/browser/playwright-report/
          retention-days: 7

  database:
    name: Database tests
    runs-on: ubuntu-latest
    timeout-minutes: 10
    defaults:
      run:
        working-directory: tests/sql
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: tests/sql/package-lock.json
      - run: npm ci
      - run: npm test
```

The time limits are guesses. Adjust them after the first runs.

## 5. Playwright's advice

We use Playwright 1.65.1.

- **Install:** [`npx playwright install --with-deps chromium`](https://playwright.dev/docs/browsers#install-system-dependencies) gets Chromium and the Linux packages it needs. [`--only-shell`](https://playwright.dev/docs/browsers#chromium-headless-shell) skips the full browser, which we don't need because our tests run without a window. The installed version accepts both together (we did a dry run on Windows).
- **Workers:** it recommends [one at a time in CI](https://playwright.dev/docs/ci#workers), for stability. Our config doesn't set this, so the draft does.
- **Retries:** off [by default](https://playwright.dev/docs/test-cli), and our config has 0. Playwright's [sample config](https://playwright.dev/docs/test-configuration) uses 2 in CI. We suggest staying at 0, because a retry can hide a real fault that comes and goes.
- **Reports:** its [sample workflow](https://playwright.dev/docs/ci#github-actions) uploads the HTML report unless the run was cancelled. The draft uploads only on failure. Our config prints a list and makes no report, so the draft turns the report on.
- **Caching browsers:** [not recommended](https://playwright.dev/docs/ci#caching-browsers). Restoring a cache takes about as long as downloading.

## 6. Cloudflare Pages

- **Previews are on by default** for [every branch other than production](https://developers.cloudflare.com/pages/configuration/branch-build-controls/#preview-branch-control), and [their addresses are public](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access). Pull requests from [other people's copies of the repo don't get one](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/#preview-urls).
- **To change this:** Settings > Build > Branch control, then choose [all branches, none or custom](https://developers.cloudflare.com/pages/configuration/branch-build-controls/#preview-branch-control). Previews can also be [limited to people we allow](https://developers.cloudflare.com/pages/configuration/preview-deployments/#customize-preview-deployments-access).
- **Previews use real data.** A preview publishes the branch's own files, and `js/app.js` (line 87) has one fixed Supabase address with no separate test setting. **Not confirmed:** whether Google sign-in works on a preview, which depends on our Supabase settings.
- **Does it wait for GitHub's checks?** By default it deploys [on every commit](https://developers.cloudflare.com/pages/configuration/branch-build-controls/) to `main`. We found no setting to wait, and its list of [reasons to skip a build](https://developers.cloudflare.com/pages/configuration/branch-build-controls/#build-skip-behavior-and-evaluation-order) doesn't mention checks. No page says so outright, so this is **our reading**.
- **Don't make Cloudflare's own check required.** It [doesn't appear when a build is skipped](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/#check-runs), which would block merging.

We could not see our Cloudflare dashboard, so our actual settings are **not confirmed**.

## 7. What `node --test` picks up

With no arguments, Node 22 runs [files with these names](https://nodejs.org/docs/latest-v22.x/api/test.html#running-tests-from-the-command-line): `*.test.js`, `*-test.js`, `*_test.js`, `test-*.js`, `test.js`, and any script in a folder called `test`. It treats `.mjs`, `.cjs` and, in newer 22 releases, TypeScript files the same way.

- **`tests/browser/*.spec.js` and `tests/sql/*.spec.mjs`:** not picked up. `.spec` isn't on the list, and our folder is `tests`, not `test`.
- **`node_modules`:** skipped. The manual doesn't say so, but [Node's source code does](https://github.com/nodejs/node/blob/v22.x/lib/internal/test_runner/runner.js).
- **Checked here:** on Node 22.15.1, `node --test` ran 63 tests, all passing. Naming our four `tests/*.test.js` files directly also gave 63. This was with Playwright installed in `tests/browser/node_modules`.

A new logic test must therefore end in `.test.js`, or it will be left out without any warning.

## Not confirmed

- The request body and workflow have not been run.
- Whether the API accepts a required check that has never run.
- How GitHub names checks from matrix jobs.
- Our current Cloudflare settings.
- Whether Google sign-in works on preview sites.
- That Cloudflare has no "wait for checks" setting. We only know its documentation doesn't show one.
