import fs from "node:fs";
import path from "node:path";
import { generateAppleClientSecret } from "../api/_lib/apple-auth.js";

function loadLocalEnvFile(filename) {
  const filepath = path.resolve(process.cwd(), filename);

  if (!fs.existsSync(filepath)) {
    return;
  }

  const fileContents = fs.readFileSync(filepath, "utf8");

  for (const rawLine of fileContents.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 1).trim();

    if (!key || process.env[key]) {
      continue;
    }

    process.env[key] = value.replace(/^['"]|['"]$/g, "");
  }
}

loadLocalEnvFile(".env.local");

try {
  const token = generateAppleClientSecret();
  process.stdout.write(`${token}\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : "Unable to generate Apple client secret."}\n`);
  process.exitCode = 1;
}
