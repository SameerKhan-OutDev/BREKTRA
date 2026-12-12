import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { findDocker, dockerFailure, wslIssue, dockerOutput } from "../server/searxng-setup.ts";

test("Docker discovery checks per-user, all-users and custom installs on each retry", () => {
  const env = { LOCALAPPDATA: resolve("local"), ProgramFiles: resolve("programs"), PATH: '"'+resolve("custom folder/resources/bin")+'";.;relative' };
  const files = new Set<string>();
  const locate = () => findDocker(env, path => files.has(String(path)));
  assert.equal(locate().cli, undefined);
  for (const root of [resolve("custom folder"), join(env.ProgramFiles, "Docker", "Docker"), join(env.LOCALAPPDATA, "Programs", "DockerDesktop")]) {
    const cli = join(root, "resources", "bin", "docker.exe");
    const desktop = join(root, "Docker Desktop.exe");
    files.add(cli);
    files.add(desktop);
    assert.deepEqual(locate(), { cli, desktop });
  }
});

test("Docker errors distinguish an offline engine from permissions and prerequisites", () => {
  for (const [stderr, expected] of [
    ["failed to connect: Access is denied", "denied"], ["failed to connect: WSL 2 missing", "wsl"],
    ["WSL error 0x80370102", "virtualization"], ["The system cannot find the file specified", "stopped"],
    ["unrecognized daemon error", "unavailable"],
  ]) assert.equal(dockerFailure({ stderr }), expected);
  assert.equal(dockerFailure({ killed: true }), "timeout");
});

test("WSL diagnostics identify missing or outdated WSL without guessing on unknown output", () => {
  assert.equal(wslIssue("The Windows Subsystem for Linux is not installed."), "wsl-missing");
  assert.equal(wslIssue("WSL version: 2.1.4.0"), "wsl-old");
  assert.equal(wslIssue("WSL version: 2.1.5.0"), undefined);
  assert.equal(wslIssue("WSL version: 2.10.0.0"), undefined);
  assert.equal(wslIssue("Unknown error"), undefined);
});

test("Docker Desktop can return an engine failure with exit code zero", () => {
  const response = { stdout: "\n", stderr: "Error response from daemon: Docker Desktop is unable to start" };
  assert.throws(() => dockerOutput(["info"], response), /unable to start/);
  assert.equal(dockerOutput(["image", "ls"], { stdout: "", stderr: "" }), "");
  assert.equal(dockerOutput(["info"], { stdout: "linux\r\n", stderr: "warning" }), "linux");
});
