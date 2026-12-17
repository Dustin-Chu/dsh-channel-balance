# 渠道余额小字

在聊天输入框右侧工具栏显示一行小字，始终把 **当前选中模型所属渠道** 的剩余额度挂在旁边，和 WorkBuddy 的积分胶囊位置与样式一致。切换模型，余额自动跟着切到对应渠道。

## 显示什么

| 当前模型 | 显示 |
|---|---|
| Our Free Model 的渠道模型（LobsterAI / Qoder / Qoder 中国版 / TRAE / Cline / Loomy / Raccoon / MiniMax Code / ZCode / Gemini） | `渠道名 · 缩写余额`，如 `TRAE · 7.5K`、`Cline · 12.3` |
| 独立 Loomy 模型 | `LOOMY · 可用积分`，如 `LOOMY · 27,810` |
| 其他模型（WorkBuddy、DeepSeek 等） | 自动隐藏，且不发起任何余额请求 |

- 数字悬停显示精确总额、账号数；Loomy 渠道未登录但本机有独立 Loomy 凭据时，回退显示独立余额。
- 渠道单位按 OFM 面板口径：Cline 为 USD、ZCode 为 Token、Gemini 为配额，其余为积分。
- 数据缓存 30 秒，前端每 30 秒刷新一次；查询失败时保留上一次读数并标注「缓存数据」。

## 前提

- 显示 OFM 渠道余额需先安装 **Our Free Model（OFM）** 插件，并在其中登录至少一个渠道。未登录的渠道显示「未登录」，不会瞎猜数字。
- 独立 Loomy 余额不依赖 OFM，走本机已登录的 Loomy 凭据。

## 数据来源与隐私

- **OFM 渠道余额**：宿主进程通过内核 RPC 调用 OFM 的 `channel-pack`（`provider.status` 判断哪些渠道已登录，`credits.balances` 读取各渠道余额），浏览器端只读本插件聚合后的快照。不改动账号、不消耗额度。
- **独立 Loomy 余额**：只读调用 `https://loomyad.xunfei.cn/api/v1/points/records`。
- 所有登录凭据只留在宿主进程内存中，**不会**下发给浏览器、写入日志或展示。浏览器端只拿到渠道名和余额数字。

## 显示条件与机制

- 判断依据是会话的 `modelSelection` 投影：优先 `next`，否则 `lastUsed`，取 `provider`。选中 OFM 渠道即命中渠道表。
- 前端 hook 一律在组件顶层无条件调用，Effect 依赖只用原始值（`provider` 等），避免切换模型时 hook 数量变化导致工具栏相邻 slot 错位。

## 限制

- 渠道表为内置 10 个（与 OFM 渠道网格一致）；OFM 新增渠道后需更新本插件才认识它，未知渠道不会显示数字。
- 不同渠道单位不同，不做跨渠道换算或汇总。
- 本插件只显示余额，不负责把渠道接入为对话模型。
