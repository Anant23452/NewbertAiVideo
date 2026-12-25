import { spawnSync } from "node:child_process";
// The preceding check:web script runs TypeScript 7 in a separate process.
const task = spawnSync(
  process.execPath,
  ["node_modules/next/dist/bin/next", "build", "apps/web"],
  {
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, NEWBERT_THREADED_BUILD: "1" },
  },
);
process.exitCode = task.status ?? 1;
