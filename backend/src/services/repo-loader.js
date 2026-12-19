import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { simpleGit } from "simple-git";

const IGNORED_DIRS = new Set([
    "node_modules", ".git", "dist", "build", ".next", "coverage",
]);

const SUPPORTED_EXTS = {
    ".js": "javascript",
    ".mjs": "javascript",
    ".jsx": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".py": "python",
    ".md": "markdown",
};

const MAX_FILE_BYTES = 200 * 1024;

export async function cloneOrPullRepo(repoUrl, targetName) {
    const reposRoot = path.resolve("repos");
    await fs.mkdir(reposRoot, { recursive: true });

    const localPath = path.join(reposRoot, String(targetName));

    let exists = false;
    try {
        await fs.access(path.join(localPath, ".git"));
        exists = true;
    } catch {
        exists = false;
    }

    if (exists) {
        await simpleGit(localPath).pull();
        console.log("Pulled existing repo", targetName);
    } else {
        await simpleGit(reposRoot).clone(repoUrl, String(targetName), ["--depth", "50"]);
        console.log("Cloned new repo", targetName);
    }

    return localPath;
}

export async function walkRepoFiles(dir, rootDir = dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const results = [];

    for (const item of entries) {
        if (IGNORED_DIRS.has(item.name)) continue;

        const fullPath = path.join(dir, item.name);

        if (item.isDirectory()) {
            const inner = await walkRepoFiles(fullPath, rootDir);
            results.push(...inner);
        } else if (item.isFile()) {
            const ext = path.extname(item.name).toLowerCase();
            const language = SUPPORTED_EXTS[ext];
            if (!language) continue;

            const stat = await fs.stat(fullPath);
            if (stat.size > MAX_FILE_BYTES) continue;

            const content = await fs.readFile(fullPath, "utf8");
            const hash = crypto.createHash("sha256").update(content).digest("hex");
            const lineCount = content.split("\n").length;

            results.push({
                path: path.relative(rootDir, fullPath),
                language,
                content,
                hash,
                lineCount,
            });
        }
    }

    return results;
}