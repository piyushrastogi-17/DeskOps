import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env";
import { AppError } from "../utils/app-error";

export interface PresignedTokenPayload {
  action: "upload" | "download";
  key: string;
  contentType?: string;
  maxBytes?: number;
  exp: number;
}

let s3ClientInstance: S3Client | null = null;

function getS3Client(): S3Client {
  if (!s3ClientInstance) {
    s3ClientInstance = new S3Client({
      region: env.S3_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3ClientInstance;
}

function localRootDir(): string {
  return path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR);
}

function resolveLocalPath(key: string): string {
  const root = localRootDir();
  const safePath = path.resolve(root, key);
  if (!safePath.startsWith(root + path.sep)) {
    throw new AppError("Invalid storage key.", 400);
  }
  return safePath;
}

export function signLocalStorageToken(payload: PresignedTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = crypto
    .createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyLocalStorageToken(token: string): PresignedTokenPayload {
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new AppError("Invalid storage token.", 403);
  }
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    throw new AppError("Invalid storage signature.", 403);
  }

  const parsed = JSON.parse(
    Buffer.from(encoded, "base64url").toString("utf8"),
  ) as PresignedTokenPayload;

  if (!parsed.exp || Date.now() > parsed.exp) {
    throw new AppError("Storage URL has expired.", 403);
  }

  return parsed;
}

export function getStorageProvider(): "s3" | "local" {
  return env.STORAGE_PROVIDER;
}

export async function getPresignedUploadUrl(params: {
  key: string;
  contentType: string;
  sizeBytes: number;
}): Promise<{ url: string; expiresInSeconds: number }> {
  const expiresInSeconds = env.PRESIGNED_URL_TTL_SECONDS;

  if (env.STORAGE_PROVIDER === "s3") {
    const command = new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: params.key,
      ContentType: params.contentType,
      ContentLength: params.sizeBytes,
    });
    const url = await getSignedUrl(getS3Client(), command, {
      expiresIn: expiresInSeconds,
    });
    return { url, expiresInSeconds };
  }

  const token = signLocalStorageToken({
    action: "upload",
    key: params.key,
    contentType: params.contentType,
    maxBytes: env.ATTACHMENT_MAX_BYTES,
    exp: Date.now() + expiresInSeconds * 1000,
  });

  return {
    url: `${env.API_PUBLIC_URL}/api/v1/attachments/storage/upload?token=${encodeURIComponent(token)}`,
    expiresInSeconds,
  };
}

export async function getPresignedDownloadUrl(params: {
  key: string;
  contentType?: string;
}): Promise<{ url: string; expiresInSeconds: number }> {
  const expiresInSeconds = env.PRESIGNED_URL_TTL_SECONDS;

  if (env.STORAGE_PROVIDER === "s3") {
    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: params.key,
      ...(params.contentType
        ? { ResponseContentType: params.contentType }
        : {}),
    });
    const url = await getSignedUrl(getS3Client(), command, {
      expiresIn: expiresInSeconds,
    });
    return { url, expiresInSeconds };
  }

  const token = signLocalStorageToken({
    action: "download",
    key: params.key,
    contentType: params.contentType,
    exp: Date.now() + expiresInSeconds * 1000,
  });

  return {
    url: `${env.API_PUBLIC_URL}/api/v1/attachments/storage/download?token=${encodeURIComponent(token)}`,
    expiresInSeconds,
  };
}

export async function putObjectBuffer(
  key: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  if (env.STORAGE_PROVIDER === "s3") {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
    return;
  }

  const filePath = resolveLocalPath(key);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
}

export async function getObjectBuffer(key: string): Promise<Buffer | null> {
  if (env.STORAGE_PROVIDER === "s3") {
    try {
      const response = await getS3Client().send(
        new GetObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
        }),
      );
      if (!response.Body) return null;
      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  try {
    const filePath = resolveLocalPath(key);
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

export async function deleteObject(key: string): Promise<void> {
  if (env.STORAGE_PROVIDER === "s3") {
    try {
      await getS3Client().send(
        new DeleteObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
        }),
      );
    } catch {
      // Ignore missing key on cleanup
    }
    return;
  }

  try {
    const filePath = resolveLocalPath(key);
    await fs.unlink(filePath);
  } catch {
    // Ignore missing file on cleanup
  }
}
