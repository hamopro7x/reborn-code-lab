import { createHash, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from "node:crypto";

function key() {
  const raw = process.env.TIKTOK_TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("TIKTOK_TOKEN_ENCRYPTION_KEY is not configured");
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length !== 32) throw new Error("TIKTOK_TOKEN_ENCRYPTION_KEY must be base64 for 32 bytes");
  return bytes;
}
export function randomToken(bytes = 32) { return randomBytes(bytes).toString("base64url"); }
export function hash(value: string) { return createHash("sha256").update(value).digest("hex"); }
export function safeEqual(a: string, b: string) {
  const aa = Buffer.from(a); const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}
export function encrypt(value: string) {
  const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return "v1:" + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function decrypt(value: string) {
  if (!value.startsWith("v1:")) throw new Error("Unsupported encrypted token");
  const raw = Buffer.from(value.slice(3), "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
