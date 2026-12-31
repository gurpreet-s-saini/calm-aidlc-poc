import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const targetDir = path.resolve(process.cwd(), "repos/spring-petclinic");
const repoUrl = process.env.UPSTREAM_REPO_URL || "https://github.com/spring-projects/spring-petclinic.git";

console.log(`Syncing full upstream Spring Boot repository from ${repoUrl}...`);
if (fs.existsSync(targetDir)) {
  fs.rmSync(targetDir, { recursive: true, force: true });
}
fs.mkdirSync(path.dirname(targetDir), { recursive: true });

execSync(`git clone --depth 1 "${repoUrl}" "${targetDir}"`, { stdio: "inherit" });
console.log(`Done! Restart 'npm run dev' to scan the fresh upstream clone at ${targetDir}`);
