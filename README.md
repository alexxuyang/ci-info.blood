# ci-info.blood

[![CI](https://github.com/alexxuyang/ci-info.blood/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alexxuyang/ci-info.blood/actions/workflows/ci.yml)

[简体中文](README.zh-CN.md) · [Provider table](tools/vendors.json) · [v0.1.0](https://github.com/alexxuyang/ci-info.blood/releases/tag/v0.1.0) · [MIT](LICENSE)

Detect continuous integration and pull request builds in pure Blood. The package and namespace are `ci_info`. No subprocesses, Git commands, network requests or runtime dependencies.

Version 0.1.0 follows the 55 provider rules in [ci-info 4.5.0](https://www.npmjs.com/package/ci-info/v/4.5.0). Of these, 29 include PR detection. Tested with Blood 0.0.28 on macOS arm64.

Cross-platform CI and weekly benchmarks use Blood 0.0.28. Select `compare_025` when running Benchmark manually to compare with 0.0.25 on the same Linux x64 runner.

## Quick start

In your app’s `package.blood`, include `caps: [.Env]` in the package declaration. Add the release with the dependency name and environment capability shown below.

```sh
blood pkg add github:alexxuyang/ci-info.blood@v0.1.0 --name ci_info --caps Env
```

Use your own namespace in place of `app`. This helper checks every matched provider.

```blood
namespace app

pub fn running_on_github() -> bool needs { std.sys.Env } {
    let info = ci_info.detect()
    info.matches("GITHUB_ACTIONS")
}
```

For deterministic tests, pass a case-sensitive map to `detect_from`. This function never reads the host environment.

```blood
namespace app

test "merge request" {
    let env: Map<str, str> = Map.new()
    env.insert("GITLAB_CI", "true")
    env.insert("CI_MERGE_REQUEST_ID", "42")
    let info = ci_info.detect_from(env)
    assert info.matches("GITLAB")
    assert info.is_pr ?? false
}
```

## Result

| Field | Meaning |
| --- | --- |
| `is_ci` | A provider or generic CI marker was detected. Exact `CI=false` overrides all signals. |
| `id`, `name` | Optional provider constant and display name. Generic CI can have neither. |
| `is_pr` | `.Some(true)` for a matching PR rule, `.Some(false)` for a non-match, `.None` for an unknown provider or missing rule. |
| `providers` | All matching IDs in rule order. The last match supplies id, name and PR status. |

Use `info.matches(id)` for membership and `ci_info.PROVIDERS` for all supported IDs. The default detector reads only known variables. No raw values are returned. These signals describe the environment, not the identity or privileges of a build. The GitHub rule matches the exact event `pull_request`, excluding `pull_request_target`.

## Choosing an environment reader

- Use `detect()` for live changes. It reads `CI` first, skips PR variables for unmatched services, and preserves every matching provider.
- Use `detect_from(env)` if you already have an environment map.
- For a fixed process environment, use the following optional bulk reader. It enumerates **all** environment entries, including unrelated variables, then indexes recognized keys without retaining the entries. The runtime snapshot is shared and may reflect an earlier capture. Later environment changes are invisible. On Windows the bulk API delegates to keyed detection for case-insensitive lookup.

```blood
namespace app

test "detect with an immutable environment" {
    let info = provide { std.sys.Env.Snapshot } { ci_info.detect_bulk() }
    if info.matches("GITHUB_ACTIONS") { assert info.is_ci }
}
```

For repeated checks within one job, store the returned `Info` and reuse it.

## Performance vs npm ci-info 4.5.0

Median microseconds per **fresh detection** after warm-up, lower is better. On an Apple M1 Max running macOS arm64, Blood 0.0.25 (release) took **4.63–5.24 μs** with live lookups and **2.37–2.69 μs** with a warm snapshot across the first nine cases. Node.js 24.19.0 ran the precompiled npm module body with its provider table reused. Normal npm imports cache the result, so these timings do **not** measure cached property reads.

| Scenario | Live | Snapshot + bulk | npm recompute | npm / live |
|---|---:|---:|---:|---:|
| local | 5.228 | 2.369 | 17.890 | 3.42× |
| generic | 4.631 | 2.419 | 16.330 | 3.53× |
| github-pr | 5.032 | 2.588 | 16.758 | 3.33× |
| github-push | 4.948 | 2.687 | 16.821 | 3.40× |
| gitlab-mr | 4.918 | 2.549 | 16.676 | 3.39× |
| jenkins | 4.955 | 2.548 | 16.502 | 3.33× |
| buildkite | 4.796 | 2.514 | 17.852 | 3.72× |
| codebuild | 4.793 | 2.523 | 18.113 | 3.78× |
| overlap | 5.238 | 2.587 | 17.059 | 3.26× |
| disabled | 0.092 | 0.062 | 0.643 | 7.01× |
| github-pr-small | 1.890 | 0.300 | 13.568 | 7.18× |
| github-pr-large | 12.252 | 14.666 | 24.881 | 2.03× |

Each column uses two runs of 14 batches. The npm column comes from the live comparison. Inputs include 64 unrelated variables except for `small` (0) and `large` (256). The `disabled` case sets `CI=false`. Ratios use unrounded times.

For one-off detection, prefer `detect()`. On the first GitHub PR check across 26 fresh processes, median detection time was 50.94 μs live and 64.61 μs with a snapshot. With 256 extra variables, scanning the snapshot was also slower than live lookup. [Raw data and methodology](benchmarks/README.md)

## Verification and benchmarks

Run `blood check`, `blood lint`, `blood test` and `blood test --release` in the library root. Node.js is only needed for the optional generation, comparison and benchmark scripts below.

```sh
node tools/generate.mjs
work=$(mktemp -d)
curl -fsSL https://registry.npmjs.org/ci-info/-/ci-info-4.5.0.tgz -o "$work/ci.tgz"
tar -xzf "$work/ci.tgz" -C "$work"
node tools/compare.mjs "$work/package"
node tools/bench.mjs "$work/package" > "$work/live.json"
node tools/bench.mjs "$work/package" --bulk --snapshot > "$work/snapshot.json"
```

The comparison uses 230 synthetic environments, covering all 55 providers. Each case checks the map, keyed and bulk paths against the same expected result. The harness checks the npm entry point and table digests before running. These are simulated inputs, not live jobs on every service.

## License

[MIT](LICENSE). Provider data and generated rules derive from [watson/ci-info](https://github.com/watson/ci-info). See the [upstream MIT notice](tools/LICENSE.ci-info).
