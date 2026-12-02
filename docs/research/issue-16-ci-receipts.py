"""Read exact-head Windows CI shard receipts for the Issue #16 research note."""
import hashlib
import io
import json
import subprocess
import zipfile

REPO = "repos/Reese-max/autodev-ng"
RUNS = [(40159560202, "2a7f2d1afdf2236b74987e9546a6590f92d1b7c7"),
        (40190586803, "24c9254d80bd176e4a4d16a9a35688739365ea7f")]
SPECS = {"tests/github-repair.test.ts", "tests/github-repair-followup-diagnostic.test.ts"}


def gh_api(path):
    return subprocess.check_output(["gh", "api", f"{REPO}/{path}"])


def main():
    evidence = []
    for run_id, sha in RUNS:
        run = json.loads(gh_api(f"actions/runs/{run_id}"))
        assert run["head_sha"] == sha and run["conclusion"] == "success"
        assert run["head_branch"] == "main" and run["event"] == "push"
        artifacts = json.loads(gh_api(f"actions/runs/{run_id}/artifacts"))["artifacts"]
        shards = []
        for artifact in sorted(artifacts, key=lambda a: a["name"]):
            if not artifact["name"].startswith("windows-regression-shard-"):
                continue
            artifact_id = artifact["id"]
            archive = gh_api(f"actions/artifacts/{artifact_id}/zip")
            with zipfile.ZipFile(io.BytesIO(archive)) as zipped:
                names = zipped.namelist()
                assert len(names) == 1 and names[0].endswith(".receipt.json")
                raw = zipped.read(names[0])
            receipt = json.loads(raw)
            assert receipt["complete"] and receipt["platform"] == "win32"
            assert str(receipt["runId"]) == str(run_id) and not receipt["failures"]
            assert receipt["manifest"]["head"] == sha and receipt["attempt"] == run["run_attempt"]
            filtered = []
            for run_round in receipt["rounds"]:
                rows = [f for f in run_round["files"] if f["path"] in SPECS]
                assert all(f["status"] == "passed" and f["tests"] > 0 and f["skipped"] == 0
                           for f in rows)
                filtered.append({"round": run_round["round"], "matchingFiles": rows})
            assert [r["round"] for r in filtered] == [1, 2]
            shards.append({"number": receipt["shard"], "artifactId": artifact_id,
                           "receiptSha256": hashlib.sha256(raw).hexdigest(),
                           "manifestHash": receipt["manifestHash"], "rounds": filtered})
        assert sorted(s["number"] for s in shards) == [1, 2, 3]
        assert len({s["manifestHash"] for s in shards}) == 1
        for round_index in (0, 1):
            names = [f["path"] for shard in shards
                     for f in shard["rounds"][round_index]["matchingFiles"]]
            assert len(names) == len(SPECS) and set(names) == SPECS
        evidence.append({"runId": run_id, "headSha": sha, "platform": "win32",
                         "conclusion": run["conclusion"], "shards": shards})
    print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    main()
