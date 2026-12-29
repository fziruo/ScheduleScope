# Preparing a ScheduleScope release

The source tree, the offline file and the demo site have separate distribution paths. Run the commands below in the project root. Building and testing work without installing npm packages.

## Local checks

Use Node.js 22 or 24. Include Python 3.9+ for the workshop adapter tests. Set the `PYTHON` environment variable if the interpreter has a different name.

```sh
node scripts/adapter-samples.cjs
npm run pages
npm test
git diff --exit-code -- examples src/fixture.js docs/scenarios.md docs/gpu-parallel.svg
```

1. Review any changed sample files and check the test summary for skipped tests. The [CI workflow](../.github/workflows/ci.yml) checks the build and tests on pushes and pull requests.
2. Open `dist/ScheduleScope.html` without a network connection. Try **联动分析 → 动态重排 → 运行改选**. The [default example](dynamic.en.md) should score **212 → 241**. Select **MARSH** and check for **18 → 0**. Try the astronomy and compute tabs too.
3. Open `dist/pages/index.html`. It should start at dynamic replay. Appending `#catalog` to its address should open the scenario catalog. The staging script rejects unrelated files in that directory.
4. Review the file list and Git history before sharing. Keep scheduler code, model files, credentials, experiment data and machine-specific paths out of the public tree. Inspect exported figures, recordings and JSON as well. They can contain task names, scores and timestamps.

## Files to share

- For a source archive, export the reviewed commit with `git archive`. Include the [license](../LICENSE), both READMEs, the [release notes](../CHANGELOG.md) and bundled examples.
- For offline use, attach the freshly built `dist/ScheduleScope.html`. Keep the asset name `ScheduleScope.html` so the README download links continue to work. The HTML source includes the MIT notice.
- For the hosted demo, use only `dist/pages/index.html`. This file includes the synthetic scheduler. The local adapter server is separate. The [adapter guide](dynamic.en.md) describes offline file exchange and running a trusted command on your own machine.

Keep the rest of `dist/` local. It can contain older archives, test artifacts and development tools. The `private` field in `package.json` guards against accidental npm publication.

## Update the [live demo](https://fziruo.github.io/ScheduleScope/)

1. For the initial setup, open **Settings → Pages** and choose **GitHub Actions** as the publishing source. See [GitHub's publishing source guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
2. Under **Actions → Deploy demo to GitHub Pages**, select **Run workflow** on `main`. The [manual workflow](../.github/workflows/pages.yml) checks for a public repository and the main branch. It builds and tests the app before uploading the isolated site directory. Only the deployment job has Pages write and identity token permissions. See [GitHub's custom workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
3. Open the deployment URL from the successful run and repeat the replay and catalog checks. If the URL changes, update the demo links in both READMEs and the guides.

## Refresh the README recording

The existing [GIF](dynamic-demo.gif) is ready to use. Regeneration requires Playwright, Sharp, Chromium and a system font with Simplified Chinese glyphs. These tools stay in the ignored build directory.

```sh
npm run pages
npm install --prefix dist/demo-tools --no-save --no-package-lock playwright sharp
node dist/demo-tools/node_modules/playwright/cli.js install chromium
node scripts/record-demo.cjs
```

Alternatively, set `SCOPE_BROWSER` to an installed Chrome or Chromium executable and skip the browser installation. The [recorder](../scripts/record-demo.cjs) opens the staged HTML in a fresh browser, blocks network requests, clicks the real replay controls and checks the displayed results. It adds English captions and a visible pointer for the recording. Review the GIF before committing it.
