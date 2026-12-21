import { AwsClient } from "aws4fetch";
import type { S3Config } from "@/lib/storage";

/** The local SeaweedFS from docker-compose.yml (credentials in docker/s3.json). */
export const TEST_S3: S3Config = {
  endpoint: process.env.TEST_S3_ENDPOINT ?? "http://localhost:8333",
  region: "us-east-1",
  bucket: process.env.TEST_S3_BUCKET ?? "portal-test",
  accessKeyId: "portal-dev-key",
  secretAccessKey: "portal-dev-secret-not-for-production",
};

/** Creates the bucket if it does not exist yet, retrying while the server starts. */
export async function ensureBucket(config: S3Config = TEST_S3): Promise<void> {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: config.region,
  });
  let last = "";
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await client.fetch(`${config.endpoint}/${config.bucket}`, { method: "PUT" });
      // 409: it already exists.
      if (response.ok || response.status === 409) return;
      last = `HTTP ${response.status} ${await response.text()}`;
    } catch (error) {
      last = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(
    `Could not create test bucket at ${config.endpoint} (is \`docker compose up -d\` running?): ${last}`,
  );
}
