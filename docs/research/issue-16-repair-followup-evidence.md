# Issue #16 — 同一 PR 的修復 revision 研究續篇

2026-12-02 · 基準 `24c9254d80bd176e4a4d16a9a35688739365ea7f` · **NEEDS_OWNER_DECISION**

維持現有兩輪回歸與診斷。以目前證據可採取兩種處置。若優先維持修復流程，擁有者可接受目前回歸門檻已通過，把歷史內層原因維持 `UNKNOWN`，等症狀再發時用新 artifact 定位。若稽核需要確切歸因，保留 #16 開啟，指定 Windows CI 維護者重現舊 job 的環境與測試順序。這兩種處置均沒有證據支持修改產品 gate 或取消同 PR 修復。

## 已知最早分歧

1. 歷史 [CI run 34469734636／job 102846569277](https://github.com/Reese-max/autodev-ng/actions/runs/34469734636/job/102846569277) 是 Windows／Node `22.23.2`、commit `8103b2129413727dc05471908a4b57d698f22561`。兩輪都在同一測試第 199 行期待 `4: published`，實收 `4: blocked`，訊息只保留 `failed`。job 的 retained regressions 因前一步失敗被跳過，artifact API 回報 0 份。附 [原始 job 紀錄摘錄](issue-16-historical-ci.log)，保留行號與時間戳。
2. 舊 `tests/github-repair.test.ts:163-199` 建立 `maxRuns=2`，首次發布後將同一 issue 的 revision 排入佇列並綁定首個 commit。舊 `src/github/runner.ts:100-117` 在這個成功完成第一輪的 fixture 中，進入第二輪時未達 entry cap。它先增量成第二輪，再呼叫 `executeIssue`；歷史紀錄與舊 `src/github/job.ts:145-149` 一致，最早可定位到 execute 回傳非 `done` 的邊界。外層 post-execution cap 寫入 `blocked`，成功分支才進入 PR 更新。現有資料缺內層 verifier、scheduler 等 receipt，對原始故障的分類和確切 gate 均維持 `UNKNOWN`。
3. [PR #19](https://github.com/Reese-max/autodev-ng/pull/19) 的診斷已合併於 `c4273ae91a28aeed86604efda5ab27d8bbfd90bd`。較早的 [CI run 38459179397](https://github.com/Reese-max/autodev-ng/actions/runs/38459179397) 未完成整套兩輪，PR 記錄該 named fixture 通過、未產出該次失敗 receipt。[PR #23](https://github.com/Reese-max/autodev-ng/pull/23) 關閉且未合併；其外層訊息提案無法補回舊內層證據。

## 可重跑的目前證據

[唯讀驗證腳本](issue-16-ci-receipts.py) 從 GitHub 取回近兩次 main CI 的六份 Windows shard receipts，核對 run ID、run attempt、GitHub 與 shard manifest 的 head SHA、Windows 平台、三個 shard 與兩輪，將指定測試檔兩輪的原始結果列與收據 SHA-256 存於 [JSON](issue-16-ci-receipts.json)。此步驟使用 `python -X utf8 -B docs/research/issue-16-ci-receipts.py`，需能唯讀存取 Actions artifacts。資料過期後仍可比對 repository 保存的結果與 artifact ID；保留期後重新下載可能不可用。

| main CI | Windows / Node | 兩輪在各 run 的結果 |
| --- | --- | --- |
| [#909 · 40159560202](https://github.com/Reese-max/autodev-ng/actions/runs/40159560202) | Windows、Node 22，`2a7f2d1afdf2236b74987e9546a6590f92d1b7c7` | repair 檔每輪 21 項、diagnostic 檔每輪 23 項，均 0 skip。三個 job 與 aggregate 成功，retained regressions 完成。 |
| [#911 · 40190586803](https://github.com/Reese-max/autodev-ng/actions/runs/40190586803) | Windows、Node 22，`24c9254d80bd176e4a4d16a9a35688739365ea7f` | 同樣每輪 21 + 23 項、0 skip；三個 job 與 aggregate 成功，retained regressions 完成。 |

`.github/workflows/ci.yml:12-28,48-76,99-100` 跑每個 native Windows shard 的兩輪與 retained tests，並收集 failure artifact；`src/engines/regression-shards.ts:132-153` 檢查 exact-head manifest 與完整兩輪。兩次連續主分支 CI 滿足綠燈條件。歷史故障的內層原因仍未驗證。綠燈與已合併診斷不能判定修正是產品、fixture、時序或契約變動。

目前 `tests/github-repair.test.ts:178-261` 涵蓋成功 revision 與受控 acceptance rejection。後者從測試自己建的 repo 與假 GitHub client 取 artifact，斷言 before/after、revision base、被拒 candidate 與 gate；這證明診斷路徑有可靠正控制。 `tests/helpers/github-repair-followup-diagnostic.ts:22-32,72-108` 從 run DB 讀最早失敗 attempt 並保持 generic failure 為 unknown。在最新流程，`src/github/runner.ts:162-179,199-224` 先確認 revision base，完成候選後才發布；`src/github/runner.ts:33-66` 核對 ancestry、open PR、head/base 與回讀。 `src/github/job.ts:176-193,208-243` 維持候選與驗收 gate。 `tests/github-repair.test.ts:188-256` 留存初次 probe、原修補、新紅綠測試、同一 PR 與 fast-forward 的合成證據。此研究只讀取和執行既有測試，不使用真實 GitHub repair。

本輪另由 Windows 測試橋在相同產品基準執行 `npx vitest run tests/github-repair.test.ts`，退出 0，21/21 通過。 [聚焦測試輸出](issue-16-local-focused.log) 以 `<repo>` 置換本機絕對路徑。橋的輸出未列 Node 版本。

## 若擁有者需要歷史歸因

由 Windows CI 維護者使用隔離 checkout，釘住舊 SHA、Node `22.23.2`、執行器映像、鎖定依賴、Git 與測試順序。先重跑 named case，若只在完整兩輪出現則保留完整順序。收集兩次一致的第一筆具體 gate/reason、前後 state、第一輪 commit、第二輪 candidate、revision round、attempt 序號與執行環境。現行診斷可作為測試專用觀測範本。若只能取得 generic `failed`，繼續標 unknown。須有一致反例才提出 follow-up 實作：只修定位的單一 gate 或修正違約 fixture，保留 fingerprint、branch ancestry、regression、acceptance、independent review 和 human merge，再要求兩次完整 Windows gate 綠燈。

## 外部來源重查（2026-12-02）

- 舊 Copilot cloud agent URL 已重新導向新 Cloud surface 文件。現行官方資料仍提供 session history、進度控制與 PR／review 工作流程，可參考其可追溯性。 [GitHub Docs](https://docs.github.com/en/copilot/concepts/copilot-surfaces/copilot-on-github)
- Jules 現行文件仍說明個別 VM、task logs、環境與 code changes，支援暫停、恢復。 [Jules](https://jules.google/docs/tasks-repos)
- Codex App 原文已標明是歷史介紹，記載內建 worktrees、diff review 與評論。OpenHands 原 Docker sandbox 頁現標 legacy，仍說明 Docker 隔離／重現，現行 Agent Server 另有 SDK 文件。這些來源只用於診斷透明度與獨立環境的設計參考。 [Codex App](https://openai.com/index/introducing-the-codex-app/) · [OpenHands 舊頁](https://docs.openhands.dev/openhands/usage/sandboxes/docker) · [OpenHands Agent Server](https://docs.openhands.dev/sdk/guides/agent-server/overview)
