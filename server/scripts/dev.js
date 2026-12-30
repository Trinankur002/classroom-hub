const { spawn, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const isWin = process.platform === "win32";
const livekitPath = path.join(__dirname, "../livekit/livekit-server.exe");
const configPath = path.join(__dirname, "../livekit/livekit.yaml");

let livekit = null;
let nest = null;
let isShuttingDown = false;

function killProcessTree(proc) {
    if (!proc || !proc.pid || proc.exitCode !== null) return;
    try {
        if (isWin) {
            execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: "ignore" });
        } else {
            try {
                process.kill(-proc.pid, "SIGTERM");
            } catch (_) {
                proc.kill("SIGTERM");
            }
        }
    } catch (_) {
        // Process already exited
    }
}

function shutdown(exitCode = 0) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    killProcessTree(livekit);
    killProcessTree(nest);
    process.exit(exitCode);
}

if (fs.existsSync(livekitPath)) {
    console.log("Starting LiveKit...");
    livekit = spawn(livekitPath, ["--config", configPath], {
        stdio: "inherit",
        detached: !isWin,
    });
    livekit.on("error", (err) => {
        console.warn("LiveKit failed to start:", err.message);
    });
    livekit.on("exit", (code) => {
        if (!isShuttingDown && code && code !== 0) {
            console.warn(`LiveKit exited with code ${code}`);
        }
    });
} else {
    console.log(
        "LiveKit binary not found at " +
            livekitPath +
            " (skipping local LiveKit executable)",
    );
}

console.log("Starting NestJS...");

nest = spawn(isWin ? "npx.cmd" : "npx", ["nest", "start", "--watch"], {
    stdio: "inherit",
    shell: isWin,
    detached: !isWin,
});

nest.on("error", (err) => {
    console.error("Failed to start NestJS:", err.message);
    shutdown(1);
});

nest.on("exit", (code) => {
    if (!isShuttingDown) {
        shutdown(code ?? 0);
    }
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
