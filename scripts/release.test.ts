import { expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const originUrl = "https://github.com/mort-sh/mort-market.git";

function withRepo(check: (repo: {
	git: (...args: string[]) => string;
	release: (...args: string[]) => { code: number; stdout: string; stderr: string };
	write: (file: string, contents: string) => void;
	sha: string;
	remote: string;
	githubRequest: string;
}) => void) {
	const dir = mkdtempSync(join(tmpdir(), "catalog-release-"));
	try {
		const cwd = join(dir, "checkout");
		const remote = join(dir, "origin.git");
		const bin = join(dir, "bin");
		const githubRequest = join(dir, "gh-called");
		const env = {
			...process.env,
			GIT_CONFIG_COUNT: "0",
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_ALLOW_PROTOCOL: "file",
		};
		const gitBin = Bun.which("git")!;
		mkdirSync(cwd);
		mkdirSync(bin);
		const git = (...args: string[]) => {
			const result = Bun.spawnSync([gitBin, ...args], { cwd, env });
			if (result.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr.toString()}`);
			return result.stdout.toString().trimEnd();
		};
		git("init", "--bare", "--initial-branch=main", remote);
		git("init", "--initial-branch=main");
		git("config", "user.name", "Catalog Test");
		git("config", "user.email", "catalog@example.invalid");
		mkdirSync(join(cwd, "scripts"));
		mkdirSync(join(cwd, ".omp-plugin"));
		for (const name of ["release.sh", "check-pins.sh"]) {
			copyFileSync(join(import.meta.dir, name), join(cwd, "scripts", name));
		}
		const write = (file: string, contents: string) => writeFileSync(join(cwd, file), contents);
		write(".gitmodules", "");
		write(".omp-plugin/marketplace.json", '{"plugins":[]}\n');
		git("add", ".");
		git("commit", "-m", "Initial catalog");
		git("remote", "add", "origin", originUrl);
		git("push", remote, "main");
		const sha = git("rev-parse", "HEAD");

		// Redirect only the network transport to the fixture; keep real Git refs and status.
		writeFileSync(join(bin, "git"), `#!/bin/sh
if [ "$1" = ls-remote ]; then
  exec "$TEST_GIT" -c "url.file://$TEST_REMOTE.insteadOf=${originUrl}" "$@"
fi
exec "$TEST_GIT" "$@"
`, { mode: 0o755 });
		writeFileSync(join(bin, "gh"), `#!/bin/sh
if [ "$1 $2" = 'run list' ]; then
  printf '%s\\n' '[{"headSha":"${sha}","status":"completed","conclusion":"failure"},{"headSha":"${"a".repeat(40)}","status":"completed","conclusion":"success"}]'
else
  printf '%s\\n' "$*" > "$TEST_GH_REQUEST"
  exit 99
fi
`, { mode: 0o755 });
		const release = (...args: string[]) => {
			const { exitCode, stdout, stderr } = Bun.spawnSync(["bash", "scripts/release.sh", ...args], {
				cwd,
				env: { ...env, PATH: `${bin}:${env.PATH}`, TEST_GIT: gitBin, TEST_REMOTE: remote, TEST_GH_REQUEST: githubRequest },
			});
			return { code: exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
		};
		check({ git, release, write, sha, remote, githubRequest });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test("plans the exact live main snapshot without adding local refs or publishing", () => {
	withRepo(({ git, release, write, sha, githubRequest }) => {
		const refs = git("show-ref");
		write("scratch.txt", "untracked files aren't part of the release\n");
		const result = release("v1.0.0");
		expect(result.code).toBe(0);
		expect(result.stdout).toContain(`Plan: create GitHub release v1.0.0 for mort-sh/mort-market at ${sha}`);
		expect(git("show-ref")).toBe(refs);
		expect(existsSync(githubRequest)).toBe(false);
	});
});

test("rejects tracked dirt and local main that is behind live main", () => {
	withRepo(({ git, release, write, sha, remote }) => {
		write(".omp-plugin/marketplace.json", '{"plugins":[]}\n\n');
		let result = release("v1.0.0");
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain("tracked changes");

		git("commit", "-am", "Update catalog");
		git("push", remote, "main");
		git("branch", "stale", sha);
		git("switch", "stale");
		git("branch", "-M", "main");
		result = release("v1.0.0");
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain("does not match live origin/main");
	});
});

test("checks duplicate and numerically newer stable tags on the remote, not locally", () => {
	withRepo(({ git, release, remote }) => {
		git("push", remote, "HEAD:refs/tags/v1.4.0", "HEAD:refs/tags/v1.10.0", "HEAD:refs/tags/v9.0.0-rc.1");
		expect(release("v1.4.0").stderr).toContain("already exists on origin");
		expect(release("v1.9.0").stderr).toContain("must be newer than v1.10.0");
		expect(release("v1.11.0").code).toBe(0);
	});
});

test("refuses to publish when CI only succeeded for a different SHA", () => {
	withRepo(({ release, sha, githubRequest }) => {
		const result = release("v1.0.0", "--publish");
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(`No successful ci.yml run for ${sha}`);
		expect(existsSync(githubRequest)).toBe(false);
	});
});

test("refuses ambiguous arguments and non-stable versions", () => {
	withRepo(({ release, githubRequest }) => {
		for (const args of [[], ["v1.0.0", ""], ["--publish", "v1.0.0"], ["v1.0.0", "--publish", "--yes"]]) {
			expect(release(...args).stderr).toContain("Usage:");
		}
		for (const tag of ["1.0.0", "v01.0.0", "v1.0.0-rc.1", "v1.0.0+meta"]) {
			expect(release(tag).stderr).toContain("expected a stable vX.Y.Z tag");
		}
		expect(existsSync(githubRequest)).toBe(false);
	});
});
