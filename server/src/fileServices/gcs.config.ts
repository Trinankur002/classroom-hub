import * as path from "path";
import * as fs from "fs";
import { Storage } from "@google-cloud/storage";

let gcsStorage: Storage;

export function resolveGcpKeyPath(keyFile?: string): string {
    if (!keyFile || !keyFile.trim()) {
        throw new Error(
            "GCP_KEY_FILE is not set. Set it to ./gcp-key.json locally or /etc/secrets/gcp-key.json in Render.",
        );
    }
    return path.isAbsolute(keyFile.trim())
        ? keyFile.trim()
        : path.resolve(process.cwd(), keyFile.trim());
}

export function getBucket() {
    const projectId = process.env.GCP_PROJECT_ID;
    const bucketName = process.env.GCP_BUCKET_NAME;
    const absPath = resolveGcpKeyPath(process.env.GCP_KEY_FILE);

    if (!projectId) throw new Error("GCP_PROJECT_ID is not set.");
    if (!bucketName) throw new Error("GCP_BUCKET_NAME is not set.");

    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
        throw new Error(
            `GCP key file not found at ${absPath}. Verify GCP_KEY_FILE points to your mounted service-account JSON file.`,
        );
    }

    try {
        JSON.parse(fs.readFileSync(absPath, "utf8"));
    } catch {
        throw new Error(
            `GCP key file at ${absPath} is not valid JSON. Re-download the service-account key from Google Cloud Console.`,
        );
    }

    if (!gcsStorage) {
        gcsStorage = new Storage({
            keyFilename: absPath,
            projectId,
        });
    }

    return gcsStorage.bucket(bucketName);
}
