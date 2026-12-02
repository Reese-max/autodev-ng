# Issue #28 — Browser lease 研究續篇

2026-12-02 · 基準 `24c9254d80bd176e4a4d16a9a35688739365ea7f` · **NEEDS_OWNER_DECISION**

建議先以隔離 Agent Window／單一新 tab 為研究預設，並要求底層 scope、effect 與解除控制的回執。若工作沒有沿用已登入狀態的必要，延後借用使用者分頁。若此需求值得承擔同一 profile 的 ambient authority，擁有者要先選定一個可被檢驗的 adapter、動作範圍和操作員 handoff 的可用性門檻。凡需要真實帳號或長時間運作，都須另有驗收與授權。

## 合併後的邊界

[PR #29](https://github.com/Reese-max/autodev-ng/pull/29) 的研究合約與參考案例已在目前 main，合併點為 `c4273ae91a28aeed86604efda5ab27d8bbfd90bd`，是基準 main 的祖先。既有 [v1 合約](issue-28-browser-capability-lease.md) 在第 139 行明載實際 adapter、控制 fence、DOM invalidation、hostile page／secret 路徑與 schema 還缺驗收。以 `git grep -n -i -E 'BrowserCapability|BrowserLeaseReceipt|browser bridge' HEAD -- src` 查得零命中。現行 repo 對真實 browser lease 記 `UNKNOWN`。已知沒有可使用的 adapter 時才呈現 `UNSUPPORTED`。

從 GitHub 重查，#13、#14、#15 已關閉，#16 仍開啟。#16 所在的最新兩次主分支 Windows 檢查已綠燈，其歷史失敗的內層 gate 尚無證據。#28 原文列出的可靠性前提尚未全數解除。 [#13](https://github.com/Reese-max/autodev-ng/issues/13) · [#14](https://github.com/Reese-max/autodev-ng/issues/14) · [#15](https://github.com/Reese-max/autodev-ng/issues/15) · [#16](https://github.com/Reese-max/autodev-ng/issues/16) · [目前主分支 CI](https://github.com/Reese-max/autodev-ng/actions/runs/40190586803)

## 驗收對照

離線執行 `node --test --test-isolation=none --test-reporter=tap docs/research/issue-28-browser-lease-check.cjs`，Windows、Node v26.7.0，退出 0，8 項測試通過。由 `tests/fixtures/browser-capability-lease-v1.json` 的 `fixtures.length` 另外計得 15 筆。預設 Node runner 在此沙箱啟子程序回 `spawn EPERM`，所以以 in-process isolation 選項保留同一組測試。[重跑腳本](issue-28-browser-lease-check.cjs) 載入現有 `tests/regressions/github-29.test.cjs`，另附 [原始 TAP](issue-28-browser-lease-fixture.tap)。測試使用靜態資料與 reference predicate，過程沒有啟動瀏覽器或橋接器。

| Issue 驗收 | 現有證據 | 尚缺證據與擬驗收 |
| --- | --- | --- |
| 四個 v1 schema、readonly inventory | `docs/research/issue-28-browser-capability-lease.md:11-119` 與 `tests/regressions/github-29.test.cjs:67-96`；測試驗 schema 標籤、canonical origin、metadata 欄位、兩個同 origin tab | 選定 adapter 後，比較觀察前後 tab、焦點、導覽與 auth state；四個 schema 應有機器驗證、freshness 上限與未知欄位處理。Receipt 需能明確查回 principal、scope、origin、generation、轉移時間與證據引用；合約示例主要以 lease ID 回查。 |
| Readonly／active、同 origin sibling、profile、跨 origin／popup | 規則檢查明確 tab、origin、允許動作，阻擋 sibling／profile／readonly click／redirect／未知能力，`tests/regressions/github-29.test.cjs:31-40,83-96,148-162` | 使用 disposable profile 加兩個 loopback fixture tab 和假登入標記，僅授權 A。在 broker 的所有實際入口驗證同 origin 的 B 和高權限面無法讀／動作，跨 origin redirect 與新 tab 不升權。留 prerequest disposition 與 recorder outcome。 |
| Takeover、失效、回收、重啟與舊引用 | fixture 傳 `domFresh=false`，另測 execution/sequence/generation、時限與匹配的 release metadata，`tests/regressions/github-29.test.cjs:18-33,119-145,165-176` | 要以可控 in-flight fixture 看 fence 前後事件、最後 dispatch 與 pending outcome、舊 lease／舊 DOM ref 拒絕、新 observation／新 generation、release 後 bridge terminal 證據。取消視為 `REJECTED`；bridge loss 或未能證明 detach 記 `UNKNOWN/UNVERIFIED`。 |
| 受保護轉移與 #12 | 參考策略有 `HANDOFF`、`DENY_EFFECT` 和帶 ref 的 `ALLOW`，`tests/regressions/github-29.test.cjs:53-59,104-116`；`ALLOW` 路徑只驗 ref 存在 | 登入、OTP、CAPTCHA、付款、consent、寄送、刪除、發布各做無帳號 fixture。先封住新 dispatch 再 handoff，最終操作也需費用、GitHub lock、review、merge/deploy 等各自關卡。Effect ref 必須解析並匹配這次 execution、實際目標與 effect digest。 |
| Page content／秘鑰／telemetry | 測的是越界 origin 回傳 `DENY_SCOPE_WIDENING` 與拒用 bad evidence ref，`tests/regressions/github-29.test.cjs:52,165-176`；資料從 fixture 載入 | 鎖 scope，收集最少 metadata。用虛構 secret sentinel，查 observation、receipt、log 和 evidence store 都沒有 cookie/token/password/storage、raw DOM 或 form secrets，且 untrusted content 不能擴大 tab/origin/action scope。 |
| Ambiguous submit 去重 | reference case 讀布林值得到 `EFFECT_UNKNOWN`，`tests/regressions/github-29.test.cjs:53` | synthetic mutation 完成後令 response 逾時，記 `ACTION_ATTEMPTED`，重讀 canonical state 再確定 disposition。有 proof 已完成時全程僅一筆 mutation；證據不足保持 `EFFECT_UNKNOWN`，交還操作員。 |
| #17 shared auth、#21 environment、#11 execution | inventory fixture 標兩 tab `USER_SESSION`，`tests/regressions/github-29.test.cjs:83-87`；execution mismatch 參考案例在 `:143-145`。合約帶 `environmentId`、`principalId`、`executionId`，見 `docs/research/issue-28-browser-capability-lease.md:37-91` | 實際 adapter 證明 shared auth 與 credential lease 各自可觀測，local-only 環境不符時拒絕，resume 不輸出憑證或轉交 cloud browser。 |

風險最高的是瀏覽器底層能力範圍大於 tab 合約、取消與 in-flight action 競態，以及登入過期後對外結果不明。擁有者若選擇借用已登入 tab，browser/runtime 維護者先交付上述全套兩 tab 測試。回執釘住 adapter、環境、fixture、execution、動作序號、前後觀測、recorder 計數與 release evidence。功能評估門檻為 0 sibling access、0 raw secret、0 stale dispatch 或重送，且每筆 consequential mutation 有 effect decision、每次 takeover 恢復前有新觀察，每次 lease 釋放有可稽核證據或 `UNKNOWN`。確認所有條件後，才由擁有者決定是否以隔離非正式帳號做 bounded canary。

## 外部來源重查（2026-12-02）

- Tabbit 仍展示目前分頁、分步執行、permission ledger、pause／takeover 與 replay。這支持操作體驗假設，實際瀏覽器權限仍須由 runtime 證明。 [Tabbit](https://go.tabbit.ai/browser-use-ai-agent)
- Tencent 舊 `skill/SKILL.md` 已回 404。透過唯讀 GitHub Contents API 重新取得 `17fab401e07a92bc51c566e5d797e33c3095b180` 的新路徑。現行文件仍要求顯式借用 tab、人工操作後重新同步、禁止擴權和盲重送，並說明 MCP 與 CLI 的能力對應。Changelog 已記錄 extension setting 控管 borrow confirmation 與 human help；repo 規則與產品行為仍待獨立 runtime 證明。 [BrowserSkill](https://github.com/Tencent/BrowserSkill) · [固定版 skill](https://github.com/Tencent/BrowserSkill/blob/17fab401e07a92bc51c566e5d797e33c3095b180/crates/bsk-cli/skill/SKILL.md) · [Changelog](https://github.com/Tencent/BrowserSkill/blob/main/CHANGELOG.md)
- Copilot 原 changelog redirect 目的頁無法取得。現行官方文件確認 assessment 與能滿足 merge rule 的批准分開、預設停用、可限制路徑，並於新 commit 撤回既有批准。 [現行 GitHub 文件](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/use-code-review#pull-request-approvals-from-copilot)
- Notion 發行說明確認可逐筆批准建議編輯，並給 workspace owner 各自控管 Agent／Custom Agents 的模型名單。Reddit 討論仍可讀，當作 session／重讀問題的單一案例。 [Notion 建議編輯](https://www.notion.com/releases/2026-08-28) · [Notion 模型控制](https://www.notion.com/releases/2026-09-09) · [Reddit](https://www.reddit.com/r/AI_Agents/comments/1uwy8v5/for_browser_agents_session_state_seems_harder/)
