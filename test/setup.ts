// Each test file gets its own empty data folder, so what one file's synthetic markets
// "learn" can never leak into another file, or into the real .autopsy folder.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.AUTOPSY_DATA_DIR = mkdtempSync(path.join(tmpdir(), "autopsy-test-"));
