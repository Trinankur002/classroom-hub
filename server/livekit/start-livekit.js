const { spawn } = require("child_process")
const net = require("net")
const fs = require("fs")
const path = require("path")
const dotenv = require("dotenv")

const PORT = 7880
const PID_FILE = path.join(__dirname, "livekit.pid")

function resolveLivekitKeys() {
    const envKeys = process.env.LIVEKIT_KEYS && process.env.LIVEKIT_KEYS.trim()
    if (envKeys) return envKeys

    let fileEnv = {}
    const envPath = path.resolve(__dirname, "../.env")
    if (fs.existsSync(envPath)) {
        fileEnv = dotenv.parse(fs.readFileSync(envPath))
    }

    const fileKeys = fileEnv.LIVEKIT_KEYS && fileEnv.LIVEKIT_KEYS.trim()
    if (fileKeys) return fileKeys

    const apiKey = (process.env.LIVEKIT_API_KEY || fileEnv.LIVEKIT_API_KEY || "").trim()
    const apiSecret = (process.env.LIVEKIT_SECRET || fileEnv.LIVEKIT_SECRET || "").trim()
    if (apiKey && apiSecret) return `${apiKey}: ${apiSecret}`

    return null
}

function isPortInUse(port) {
    return new Promise((resolve) => {
        const server = net.createServer()

        server.once("error", () => resolve(true))

        server.once("listening", () => {
            server.close()
            resolve(false)
        })

        server.listen(port)
    })
}

async function startLiveKit() {
    const inUse = await isPortInUse(PORT)

    if (inUse) {
        console.log("LiveKit already running on port 7880")
        return
    }

    console.log("Starting LiveKit server...")

    const livekitPath = path.join(__dirname, "livekit-server.exe")
    const configPath = path.join(__dirname, "livekit.yaml")

    if (!fs.existsSync(livekitPath)) {
        console.warn(
            `LiveKit binary not found at ${livekitPath}. Use LiveKit Cloud or Docker (see docs/EXTERNAL_SERVICES_SETUP.md).`
        )
        return
    }

    const livekitKeys = resolveLivekitKeys()
    if (!livekitKeys) {
        console.warn(
            "LIVEKIT_KEYS is not set (and LIVEKIT_API_KEY/LIVEKIT_SECRET are incomplete). " +
                "Because server/livekit/livekit.yaml no longer stores keys, set LIVEKIT_KEYS=\"api_key: api_secret\" before starting local LiveKit."
        )
        return
    }

    const livekit = spawn(livekitPath, ["--config", configPath], {
        stdio: "inherit",
        env: { ...process.env, LIVEKIT_KEYS: livekitKeys },
    })

    fs.writeFileSync(PID_FILE, livekit.pid.toString())

    livekit.on("exit", () => {
        if (fs.existsSync(PID_FILE)) {
            fs.unlinkSync(PID_FILE)
        }
    })

    process.on("SIGINT", () => {
        console.log("Stopping LiveKit...")
        livekit.kill()
        process.exit()
    })
}

startLiveKit()