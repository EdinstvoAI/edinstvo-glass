import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "glass-edge-releases-"));
const releases = [
  ["dev", "6bc8a8fd8c3a552b53ec9d4788d444d6ad35c4bd"],
  ["pr6", "18ab3de8054140cde96f06e8a06abf64e8e8042d"],
  ["optics", "a1271b7f9c859e86409820d41b5bf5d562608cb3"],
];
try {
  for (const [label, revision] of releases) {
    const target = join(scratch, label);
    mkdirSync(target);
    const archive = execFileSync("git", ["archive", revision, "src", "tsconfig.json"], { cwd: root });
    execFileSync("tar", ["-x", "-C", target], { input: archive });
    execFileSync("npm", ["run", "build", "--", "--project", join(target, "tsconfig.json"), "--outDir", join(root, "demo", "edge-releases", label)], { cwd: root, stdio: "inherit" });
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
