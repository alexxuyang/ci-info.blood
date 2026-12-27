# ci-info.blood 与 npm ci-info 4.5.0

Apple M1 Max · macOS arm64 · Blood 0.0.25 Release · Node.js 24.19.0

[第一轮数据](run-1.json) · [第二轮数据](run-2.json) · [Node.js 驱动](../tools/bench.mjs) · [Blood 驱动](../tools/bench.blood.in)

每项使用独立进程和模拟变量，核对 CI 标记、平台 ID、名称、PR 状态和所有匹配项。默认加入 64 个无关变量，small 为 0 个，large 为 256 个。热循环还带有一至两个驱动标志。统计两轮合并中位数，倍数等于 npm 耗时除以 Blood 耗时。不同表格衡量的工作不同，不汇总成总分。

## 首次使用

每端每场景 26 个新进程。计时从进程内部开始，排除运行时启动和编译 Blood 的时间。Blood 首次调用 detect()，Node 首次 require 已解压的 npm 包目录，包含模块解析、JS 编译、加载 vendors.json 和检测。操作系统文件缓存未清空。

| 场景 | Blood μs | npm μs | 倍数 |
|---|---:|---:|---:|
| local | 14.624 | 899.417 | 61.50× |
| generic | 63.250 | 886.229 | 14.01× |
| github-pr | 66.624 | 992.000 | 14.89× |
| github-push | 63.542 | 1115.396 | 17.55× |
| gitlab-mr | 65.791 | 1069.417 | 16.25× |
| jenkins | 62.749 | 997.688 | 15.90× |
| buildkite | 64.416 | 1011.438 | 15.70× |
| codebuild | 64.812 | 942.563 | 14.54× |
| overlap | 64.355 | 1075.771 | 16.72× |
| disabled | 60.645 | 809.250 | 13.34× |
| github-pr-small | 58.459 | 1012.542 | 17.32× |
| github-pr-large | 84.020 | 1035.604 | 12.33× |

## 每次重新读取环境

Blood 调用 detect()。npm 默认缓存结果，这里使用预编译的 npm 原始模块函数体和已加载的规则表，每次传入新的 exports 并读取 process.env。只用于衡量重新检测成本，不能当成普通 npm 属性访问。

| 场景 | Blood μs | npm μs | 倍数 |
|---|---:|---:|---:|
| local | 8.353 | 17.480 | 2.09× |
| generic | 8.738 | 16.332 | 1.87× |
| github-pr | 9.228 | 17.095 | 1.85× |
| github-push | 9.045 | 16.739 | 1.85× |
| gitlab-mr | 9.061 | 16.643 | 1.84× |
| jenkins | 9.074 | 16.518 | 1.82× |
| buildkite | 8.756 | 17.990 | 2.05× |
| codebuild | 8.892 | 18.154 | 2.04× |
| overlap | 9.157 | 17.175 | 1.88× |
| disabled | 8.767 | 0.638 | 0.07× |
| github-pr-small | 3.834 | 13.429 | 3.50× |
| github-pr-large | 21.195 | 25.178 | 1.19× |

## 预构建环境表

Blood 使用 detect_from(Map)，JS 向同一个模块函数体传入预建的普通对象。两者均不计环境表构建时间。JS 仍构建导出对象和各平台布尔属性，Blood 只保留命中列表，两端完成的内部工作不同。

| 场景 | Blood μs | npm μs | 倍数 |
|---|---:|---:|---:|
| local | 0.268 | 3.802 | 14.17× |
| generic | 0.254 | 3.786 | 14.91× |
| github-pr | 0.273 | 3.922 | 14.37× |
| github-push | 0.272 | 3.824 | 14.08× |
| gitlab-mr | 0.271 | 3.785 | 13.99× |
| jenkins | 0.271 | 3.825 | 14.13× |
| buildkite | 0.266 | 3.883 | 14.62× |
| codebuild | 0.277 | 3.907 | 14.11× |
| overlap | 0.290 | 3.894 | 13.42× |
| disabled | 0.021 | 0.318 | 15.31× |
| github-pr-small | 0.267 | 3.503 | 13.11× |
| github-pr-large | 0.286 | 4.096 | 14.33× |

## 已缓存结果

轮流读取 16 个预建结果的 is_ci / isCI 并计数，Blood 每项 1.08 ns，Node 每项 6.22 ns。这个数值包括索引、分支和循环成本，不能解读为单个字段读取的精确耗时。npm 在首次加载后自动复用结果，Blood 调用方可以保存 detect() 返回值。

## 复测

热循环按 Blood、Node、Node、Blood 的顺序执行，每轮每端 2 个进程，每个进程自动校准至每批约 6 ms 以上，再采 7 批。每端两轮共 28 个样本。原始 first 数组为纳秒，其他数组为 [迭代次数, 批次纳秒数]。结果只反映上述设备和固定输入。未测真实流水线耗时或峰值内存。

在库根目录运行，需将 Blood 和 Node.js 加入 PATH。驱动在运行前核对 npm 源码和规则文件的摘要。

```sh
work=$(mktemp -d)
curl -fsSL https://registry.npmjs.org/ci-info/-/ci-info-4.5.0.tgz -o "$work/ci.tgz"
tar -xzf "$work/ci.tgz" -C "$work"
node tools/bench.mjs "$work/package" > "$work/results.json"
```
