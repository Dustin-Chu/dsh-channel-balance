# dsh-channel-balance

> 在 DeepSeek Harness（DSH）输入框旁显示**当前模型所属渠道的剩余额度**，切换模型自动跟着切渠道。

一个独立的 DSH 插件包。选中任一 Our Free Model（OFM）渠道模型就显示该渠道余额；选中独立 Loomy 模型则显示 Loomy 积分；其他模型（WorkBuddy、DeepSeek 等）自动隐藏。样式与 WorkBuddy 的积分胶囊一致，紧凑小字，不占用额外空间。

```
[ + 工作区内修改 电脑控制 记忆·智能 ]        TRAE · 2.1K   Hy4 flash   [发送]
                                              ↑ 当前渠道余额
```

## 前提

- **DSH ≥ 0.3.0-rc.2**。
- 显示 OFM 渠道余额需先安装 [Our Free Model](https://github.com/Ebony-Vinyl/dsh-our-free-model)（OFM）插件，并在其中**登录至少一个渠道**。未登录的渠道显示「未登录」，不猜数字；没有 OFM 也能装本插件，只是渠道余额读不到。
- 独立 Loomy 余额不依赖 OFM，走本机已登录的 Loomy 凭据（AstrBot 配置或环境变量）。

## 显示规则

| 当前模型 | 显示 |
|---|---|
| OFM 渠道模型（LobsterAI / Qoder / Qoder 中国版 / TRAE / Cline / Loomy / Raccoon / MiniMax Code / ZCode / Gemini） | `渠道名 · 缩写余额`，如 `TRAE · 2.1K`、`Cline · 12.3` |
| 独立 Loomy 模型 | `LOOMY · 可用积分`，如 `LOOMY · 27,810` |
| 其他模型 | 隐藏，且不发起任何余额请求 |

- 数字悬停显示精确总额与账号数；Loomy 渠道未登录但本机有独立 Loomy 凭据时，回退显示独立余额。
- 单位按 OFM 面板口径：Cline 为 USD、ZCode 为 Token、Gemini 为配额，其余为积分。
- 数据缓存 30 秒，前端每 30 秒刷新；查询失败保留上次读数并标注「缓存数据」。

## 安装

在 DSH 插件管理器里添加本仓库，或用命令行：

```
dsh plugin --profile desktop add github:YOUR_USERNAME/dsh-channel-balance
```

`--profile` 填你实际使用的 profile 名称。装完按提示生效即可，无需重启。

## 它是怎么工作的

- **宿主侧**注册两条只读路由：
  - `/__ofm__/balance`：通过内核 RPC 调用 OFM 的 `channel-pack`（`provider.status` 判断哪些渠道已登录，`credits.balances` 读取余额），聚合成本插件自己的快照。
  - `/__loomy__/balance`：读取本机 Loomy 凭据，调用 Loomy 官方积分接口。
- **浏览器侧**在 `conversation.input.right` 插槽注册一个只读徽章，读取当前会话的 `modelSelection` 投影（取 `next ?? lastUsed` 的 `provider`），按 provider 命中渠道后显示对应余额。
- 内核 RPC 的调用方式与社区余额插件一致；这里内联实现，本插件自包含，不依赖再装第二个插件。

## 隐私

- 所有登录凭据只留在宿主进程内存中，**不会**下发给浏览器、写入日志或展示。浏览器端只拿到渠道名和余额数字。
- 只读余额接口，不改动账号、不消耗额度。

## 限制

- 渠道表内置 10 个（与 OFM 渠道网格一致）；OFM 新增渠道后需更新本插件才认识它，未知渠道不显示数字。
- 不同渠道单位不同，不做跨渠道换算或汇总。
- 本插件只显示余额，不负责把渠道接入为对话模型。

## 致谢

内核 RPC 调用 `channel-pack` 的思路参考了社区插件 [dsh-our-free-model-balance-zxp](https://github.com/zengxiangpeng123/dsh-our-free-model-balance-zxp)，在此致谢。

## 许可

MIT
