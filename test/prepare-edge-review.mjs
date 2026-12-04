import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "glass-edge-releases-"));
try {
  for (const [label, revision] of [["dev", "6bc8a8fd8c3a552b53ec9d4788d444d6ad35c4bd"], ["pr6", "e61cf0db2aa1af0ae9b527be73bf7331090d8597"]]) {
    const target = join(scratch, label);
    mkdirSync(target);
    const archive = execFileSync("git", ["archive", revision, "src", "tsconfig.json"], { cwd: root });
    execFileSync("tar", ["-x", "-C", target], { input: archive });
    execFileSync("npm", ["run", "build", "--", "--project", join(target, "tsconfig.json"), "--outDir", join(root, "demo", "edge-releases", label)], { cwd: root, stdio: "inherit" });
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
