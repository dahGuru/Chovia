import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const baseRef = process.env.FORMAT_BASE_REF;
if (!baseRef) {
  console.error("FORMAT_BASE_REF must identify the target commit for changed-file formatting.");
  process.exit(2);
}

let changedFiles;
try {
  changedFiles = execFileSync(
    "git",
    ["diff", "--name-only", "--diff-filter=ACMRT", `${baseRef}...HEAD`],
    {
      encoding: "utf8",
    },
  )
    .split(/\r?\n/)
    .filter(Boolean)
    .filter((file) => /\.(?:[cm]?js|[cm]?ts|tsx|jsx|json|md|mdx|ya?ml|css|scss|html)$/.test(file))
    .filter((file) => existsSync(path.resolve(file)));
} catch (error) {
  console.error(`Could not compare formatting changes to ${baseRef}.`, error);
  process.exit(2);
}

if (changedFiles.length === 0) {
  console.log("No changed files use a configured Prettier parser.");
  process.exit(0);
}

const prettier = path.resolve("node_modules/prettier/bin/prettier.cjs");
const result = spawnSync(process.execPath, [prettier, "--check", ...changedFiles], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
