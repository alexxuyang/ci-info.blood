# ci-info.blood

[![CI](https://github.com/alexxuyang/ci-info.blood/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/alexxuyang/ci-info.blood/actions/workflows/ci.yml)

[English](README.md) · [平台规则表](tools/vendors.json) · [v0.1.0](https://github.com/alexxuyang/ci-info.blood/releases/tag/v0.1.0) · [MIT](LICENSE)

纯 Blood 实现的持续集成环境检测库，包名为 `ci_info`。无需运行 Git、启动子进程或访问网络。首版按 npm `ci-info@4.5.0` 的规则识别 55 个平台，其中 29 个支持 PR 检测。

跨平台 CI 和每周性能测试使用 Blood 0.0.28。手动运行 Benchmark 时，勾选 `compare_025` 可在同一台 Linux x64 机器上对照 0.0.25。

## 快速开始

在应用的 `package.blood` 中为包声明添加 `caps: [.Env]`，然后在项目根目录安装。下面的命令指定了依赖名和读取环境变量所需的能力。

```sh
blood pkg add github:alexxuyang/ci-info.blood@v0.1.0 --name ci_info --caps Env
```

把 `app` 换成你的命名空间。下面的函数会检查所有命中的平台。

```blood
namespace app

pub fn running_on_github() -> bool needs { std.sys.Env } {
    let info = ci_info.detect()
    info.matches("GITHUB_ACTIONS")
}
```

测试时可向 `detect_from` 传入区分大小写的变量表。这个函数不会读取宿主环境。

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

## 返回值 Info

- `is_ci` 表示是否检测到 CI。精确的 `CI=false` 会关闭所有检测。只有通用标记时，平台 ID 和名称可以为空。
- `providers` 按规则顺序保留所有匹配项，`matches(id)` 判断其中任一平台。所有支持的 ID 见 `ci_info.PROVIDERS`。`id`、`name` 和 `is_pr` 取最后命中的平台。
- `is_pr` 为可选布尔值。匹配 PR 规则为真，有规则但未命中为假，没有对应规则为未知。GitHub Actions 仅匹配 `pull_request`，不包含 `pull_request_target`。
- 环境变量可由调用方设置，请勿据此授予权限。

## 选择环境读取方式

默认的 `detect()` 按需查询已知变量，允许环境在调用间变化。已有变量表时可直接使用 `detect_from(env)`。两个接口都保留多平台匹配顺序。

如果任务环境固定，且允许枚举全部环境变量，可以使用以下写法。

```blood
namespace app

test "detect with an immutable environment" {
    let info = provide { std.sys.Env.Snapshot } { ci_info.detect_bulk() }
    if info.matches("GITHUB_ACTIONS") { assert info.is_ci }
}
```

`detect_bulk()` 扫描环境列表，只给相关键建立索引，不在返回值中保留环境内容。运行时快照可能已由其他调用创建，不反映之后的环境变化。Windows 下改用按键查询以保留大小写语义。任务中要多次判断时，直接复用同一个 `Info` 即可。

## 与 npm ci-info 4.5.0 的性能对比

下表为预热后**每次重新检测**的耗时中位数，单位为 μs，越低越好。测试机为 Apple M1 Max，系统为 macOS arm64。前九项常规场景中，Blood 0.0.25 发布构建实时检测耗时 **4.63–5.24 μs**，预热快照批量检测耗时 **2.37–2.69 μs**。Node.js 24.19.0 重新执行预编译的 npm 模块代码并复用平台规则表。npm 通常会缓存导出值，下表**不衡量读取缓存属性的耗时**。

| 场景 | 实时 | 快照批量 | npm 重算 | npm / 实时 |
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

每列取两轮共 28 批数据的中位数。npm 列来自实时对照组，倍数按未舍入的耗时计算。除 `small` 和 `large` 分别加入 0 和 256 个无关变量外，其余场景均加入 64 个。`disabled` 表示设置了 `CI=false`。

只检测一次时建议用 `detect()`。在 26 个新进程中首次检测 GitHub PR，实时和快照耗时中位数分别为 50.94 μs 和 64.61 μs。额外变量达到 256 个时，快照扫描也比实时查询慢。[原始数据与测试方法](benchmarks/README.md)

## 验证与复测

在库根目录执行 `blood check`、`blood lint`、`blood test` 和 `blood test --release`。只有下面可选的规则生成、对照测试和性能测试需要 Node.js。

```sh
node tools/generate.mjs
work=$(mktemp -d)
curl -fsSL https://registry.npmjs.org/ci-info/-/ci-info-4.5.0.tgz -o "$work/ci.tgz"
tar -xzf "$work/ci.tgz" -C "$work"
node tools/compare.mjs "$work/package"
node tools/bench.mjs "$work/package" > "$work/live.json"
node tools/bench.mjs "$work/package" --bulk --snapshot > "$work/snapshot.json"
```

对照脚本先校验 npm 入口和平台规则文件的摘要，再用 230 组模拟环境覆盖全部 55 个平台，分别核对变量表、按键读取和批量扫描三条路径。测试未在所有平台的真实任务中运行。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。平台数据和生成规则源自 [watson/ci-info](https://github.com/watson/ci-info)，保留[上游 MIT 声明](tools/LICENSE.ci-info)。
