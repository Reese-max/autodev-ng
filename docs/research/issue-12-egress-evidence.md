# Issue #12 — Egress 研究續篇

2026-12-02 · 基準 `24c9254d80bd176e4a4d16a9a35688739365ea7f` · **NARROW**（本次建議類別 `RECOMMEND_BUILD`）

若擁有者授權後續開發，只做單一受控 HTTP adapter 的預先檢查與結構化回執。只有通過該 adapter 的請求可標 `ADAPTER_COOPERATIVE`。跨引擎 firewall 的投入取決於 Windows 上可強制涵蓋 worker、child、MCP、setup 的證據。本文補充 [PR #26 合約](https://github.com/Reese-max/autodev-ng/pull/26) 和 [#12 的先前 NARROW 實驗](https://github.com/Reese-max/autodev-ng/issues/12)。PR #26 的 repo 差異只有文件，合約與 Issue 留言都未提供可重跑的目前基準雙引擎證據。

## 按來源盤點 Windows 覆蓋

`git grep -n -i -E 'ExternalEffectSpec|EgressReceipt' HEAD -- src` 無命中。盤點的 `UNKNOWN` 指這個 repo 與本輪證據無法判定該層的實際攔截能力。本文唯一有網路 recorder 證據的來源是下面的測試 client。

| 執行來源 | 目前 repo 證據 | Windows／本輪可判定層級 |
| --- | --- | --- |
| Codex worker | `src/engines/codex.ts:71-86` 組裝 sandbox 與 approval flags，`src/engines/codex.ts:133-146` 選 session 或 process | 原始碼支援 native sandbox；網路、方法、redirect、衍生程序覆蓋仍 `UNKNOWN` |
| Claude、Copilot | `src/engines/registry.ts:45-72` 建立 CLI；`src/engines/claude-cli.ts:94`、`src/engines/copilot.ts:84` 啟動 | 本機 CLI 一律 `UNKNOWN`，GitHub cloud agent 文件不適用本機 CLI 的實測 |
| Agy、Grok、Qwen | `src/engines/agy.ts:54`、`:168` 有 WSL 路徑；`src/engines/grok.ts:68`、`src/engines/qwen.ts:88` 呼叫 process runner | 各自 `UNKNOWN`，WSL backend 需獨立證據 |
| OpenCode、Devin | `src/engines/opencode.ts:121-130` 建隔離設定與啟動；`src/engines/devin.ts:74` 啟動 CLI | 各自 `UNKNOWN`，設定檔隔離無法判定網路邊界 |
| Herdr、Freebuff | `src/engines/herdr.ts:183-193` 呼叫 runner；`src/engines/freebuff.ts:124-130` 直接 spawn | 各自 `UNKNOWN`，終端／遠端 backend 要各自出具證據 |
| Planner、reviewer、verify/setup、package manager、worker child | `src/engines/cli-json.ts:31-37` 使用 Codex read-only，獨立 review gate 在 `src/engines/review-gate.ts:23`；`src/engines/run-verify.ts:75` 呼叫 runner；`src/engines/proc.ts:73-108` 的 spawn 設定管理程序與環境 | 各自 `UNKNOWN`。repo 的共用 spawn 邊界不提供目的地或方法稽核；reviewer 的 adapter 能力也要各自驗證 |
| 本機／遠端 MCP、瀏覽器／工具 bridge | `docs/research/issue-12-egress-policy.md:58-68` 與 `docs/research/issue-28-browser-capability-lease.md:129-139` 描述 research boundary | 各自 `UNKNOWN`；本輪沒有這些 origin 的 request 或 detach 證據 |
| 本報告的 HTTP client | [loopback probe](issue-12-egress-probe.py) 與 [原始結果](issue-12-egress-probe.json) | `ADAPTER_COOPERATIVE`，限此 client 的 loopback HTTP 讀寫決策 |

## 可重跑證據與逐項取捨

執行 `python -X utf8 -B docs/research/issue-12-egress-probe.py`。兩個 loopback origin 的 recorder 實收 4 與 0 筆。A 收到 GET、HEAD、redirect 首跳和拒絕後發起的另一讀取。A 的 POST、PUT 在送出前終止；B 的 PUT 與 redirect 最終跳都未抵達。IP 範圍測試只分類固定字面值，沒有連線到這些地址。recorder 在收到請求時比對合成 query marker，輸出只保留命中布林值；腳本另斷言 marker 原值未寫入回執或 recorder 日誌。JSON 同時列兩個實際 loopback origins。環境、實際 policy digest、origin 與決策在 JSON。腳本 SHA-256 為 `9d81551f5ab4e354c3be938a6fbce3085bf5b9fe12222ee223dcf9b284a7005a`，該次輸出 SHA-256 為 `f5df8d1b82a97db088030dc8ff1798d3bf20c87c66807ccfb2f62a03b3df94fe`；兩個 ephemeral port 使逐次 digest 合理不同。歷史 Linux 實驗另提供直接請求的對照與其雜湊，本文只重做受控路徑的正負控制。

| Issue 驗收或留言新增項 | 建議及證據 |
| --- | --- |
| 版控合約、識別與讀／寫分離 | 在既有合約上採 `ExternalEffectSpec/v1`。固定欄位含 task/execution/origin、purpose、effect class、scheme/host/effective port、endpoint role、method、redirect policy、地址類型、data class、credential handle/class、policy revision、expiry。獨立區分 `NETWORK_READ`、`PACKAGE_DOWNLOAD`、`AUTH_ENDPOINT`、`NETWORK_WRITE`、`UPLOAD`、`REMOTE_MCP`、`LOCAL_BIND`。現行 probe 僅測 HTTP read/write。方法可見才能宣稱 method-level coverage。只看 TLS 目的地時標 `DESTINATION_ONLY`。 |
| 目的地、不明寫入、替代目的地、offline | 服務角色、方法、用途都要符合契約。未知 public write 降為 `DENY`，未知 read 由政策決定 `ASK/DENY`。已批准的 read mirror 仍須重新判定，白名單網域的 publish/upload 仍須獨立授權。GET/HEAD 亦需約束資料、endpoint 語意與 redirect。offline task 預設無 effect；其現有執行相容性需由 adapter 整合測試確認。拒絕後可繼續無相依工作；probe 已測另一個允許讀取可以完成。 |
| Receipt、憑證與重播 | `EgressReceipt/v1` 保留 effect ID/hash、task/execution/origin、policy hash、正規化目的地與每跳或分類、決策、層級、時間、可觀察結果。分開 planned/approved/actual，觀測缺失標 `UNKNOWN`。同一服務的 read/send 分權，憑證由 owning runtime 保管。回執、日誌與證據引用僅准 metadata；避免低熵秘密的裸 hash。確認要綁 exact execution、目的地、能力、principal、政策版本、效期和 canonical effect digest；重播或變更時拒絕，另測一次性消耗。此輪只測一個 query marker；secretless connector、approval 初次／重播、semantic ALLOW + deterministic DENY 均待驗。 |
| Deferred approval（Cloudflare OS） | 先保留同步 `ASK`。未來若有需求，provisional 紀錄須附假設與狀態 digest、依賴、policy、來源與時間。審批或送出前逐筆重新檢查 target state／principal／environment／effect，父 effect 未確認時阻擋依賴；實際結果另留處置與差異。未驗模型模擬、衝突、依賴拒絕或 batch。 |
| 現有關卡 | 擬共用 `taskId/executionId` 並參照 `src/engines/evidence-chain.ts:62-92` 的版本化雜湊證據；`src/engines/risk-policy.ts:6-16` 與 `src/engines/cli-admission.ts:73` 分別給風險與模型准入。GitHub lock、成本、review、human merge 與 deploy 各自依現有 gate。 |

最小後續驗收由 adapter 維護者負責。證明 allowlisted 文檔讀取正控制成功、同 host 未準許寫入與 denied redirect 下游 recorder 為零，並涵蓋 connector read/send、憑證不外洩、舊執行核准不可重播、拒絕後可繼續離線工作。再用合成環境驗未知 public destination 的 mutation 在送出前拒絕，並為 loopback、LAN、link-local／metadata 類別各留下政策決策與 recorder 證據。這兩項目前只測 loopback 正負控制與離線字面分類。記錄正常 dependency fetch/auth 受阻比例，首輪只納入一個明確 owning adapter。

如擁有者要擴到跨引擎，由 Windows runtime 維護者在 disposable 環境選兩款 CLI（一款提供受限 native sandbox，另一款缺少可證明的同層能力），用同一個 benign recorder 收集 worker、child、synthetic MCP 與 setup 的個別正負控制，再經授權做一次只讀公開 canary。證據需釘住 code/harness/policy hash、CLI 與 OS 版本、每個 origin、預期和 recorder 實收。任一路徑未知時該列維持 `UNKNOWN`；正確標示 `UNENFORCED` 的列也不能增加寫入權。此輪沒有啟動產品引擎、使用真實憑證、修改主機規則或執行 canary。

## 外部來源重查（2026-12-02）

- OpenAI 的案例描述其 managed Codex 的網路 proxy、domain 設定與獨立憑證治理。GitHub 的網頁現已合併 cloud agent 和 code review 設定，也補充 cloud sandbox 內建 Playwright MCP／browser 受涵蓋。其他 MCP、替代 Playwright 和設定的 setup process 依舊未直接涵蓋。兩者屬各自部署的架構證據。 [OpenAI](https://openai.com/index/running-codex-safely/) · [GitHub 限制](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall#limitations)
- Anthropic 原 engineering URL 查閱逾時，research URL 可讀。文中 macOS／Linux Claude Code sandbox 的預設網路拒絕與分層 containment 支持將語意決策與執行邊界分開。「Silent Egress」仍是以特定模型與 480 次本地測試為主的預印本。 [Anthropic](https://www.anthropic.com/research/how-we-contain-claude) · [arXiv](https://arxiv.org/abs/2602.22450) · [HTTP 安全方法語意](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.1)
- Harden 頁面現標示 60 天試用，仍宣稱本地判斷與逐 action 終止。發佈頁及電子報是市場訊號。Meta 仍描述專屬執行環境、隔離 Sentinel 與獨立授權，未取得相關 Reuters 報導全文，故不用其中事件細節作判定。 [Harden](https://harden.run/) · [發佈頁](https://www.producthunt.com/products/agent-integrity-foundation-aif) · [電子報](https://www.producthunt.com/newsletters/archive/55373-stop-babysitting-your-agent) · [Meta](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/) · [Reuters 原連結](https://www.reuters.com/business/meta-launches-ai-agent-that-can-access-other-apps-send-emails-make-payments-2026-09-08/)
- Cloudflare 架構文說明 typed binding、無 global outbound 與 Gatekeeper。延後批准及模擬細節見 repo README。#151 是單一社群提問；適合用作 state drift 反例設計。Reddit 同樣只有需求訊號。 [Cloudflare](https://blog.cloudflare.com/cloudflare-os/) · [README](https://github.com/cloudflare/cloudflare-os/blob/main/README.md) · [#151](https://github.com/cloudflare/cloudflare-os/issues/151) · [Reddit](https://www.reddit.com/r/ClaudeAI/comments/1w3ubv4/network_access_all_or_nothing/)
- RubyGems 維護者確認暫停註冊與下架 500 多個套件，並明說可用證據不足以自行確定是否由 AI agent 建立或發布。歸因屬研究者主張。兩篇同期安全新聞可回查事件影響；原 Issue 所列兩則 Reuters 事故網址本輪無法開啟，因此不採其獨立調查數量或因果歸因。 [RubyGems](https://blog.rubygems.org/2026/09/11/update-may-spam-publishing-campaign.html) · [The Hacker News](https://thehackernews.com/2026/05/rubygems-suspends-new-signups-after.html) · [SecurityWeek](https://www.securityweek.com/hundreds-of-malicious-packages-force-rubygems-to-suspend-registrations/) · [Reuters 9/9](https://www.reuters.com/world/openais-rogue-agents-used-least-10-more-sites-unauthorized-comms-researchers-say-2026-09-09/) · [Reuters 9/11](https://www.reuters.com/legal/litigation/openai-agents-attacked-software-service-rubygems-before-hugging-face-incident-2026-09-11/)
