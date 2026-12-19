// Muta toate fisierele din storage-ul S3 actual (Supabase) pe Cloudflare R2.
//
// Pe Mac, in ~/appmaxing/.env.local, pastreaza S3_* (Supabase) si adauga:
//   R2_ACCOUNT_ID=cdf7ac8512400a4bc56384ddc9431869
//   R2_ACCESS_KEY_ID=...        (din Cloudflare > R2 > Manage API tokens)
//   R2_SECRET_ACCESS_KEY=...
//   R2_BUCKET=appmaxing         (optional, implicit appmaxing)
// Apoi:  pnpm storage:to-r2            copiaza (se poate rula de cate ori vrei, sare peste ce exista)
//        pnpm storage:to-r2 --switch   copiaza si apoi schimba S3_* din .env.local pe R2
//
// Scriptul creeaza bucket-ul daca lipseste si pune CORS (upload direct din browser).
import { loadEnvConfig } from "@next/env";
import fs from "node:fs";
import path from "node:path";

loadEnvConfig(process.cwd());

const ORIGINS = (process.env.R2_CORS_ORIGINS ?? "https://appmaxing.vercel.app,http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function need(name: string) {
  const v = process.env[name];
  if (!v) {
    console.error(`[r2] Lipseste ${name} in .env.local. Vezi comentariul din scripts/storage-to-r2.ts.`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const s3 = await import("@aws-sdk/client-s3");
  const sw = process.argv.includes("--switch");

  const accountId = need("R2_ACCOUNT_ID");
  const dstEndpoint = process.env.R2_ENDPOINT ?? `https://${accountId}.r2.cloudflarestorage.com`;
  const dstBucket = process.env.R2_BUCKET ?? "appmaxing";
  const dst = new s3.S3Client({
    endpoint: dstEndpoint,
    region: "auto",
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY") },
  });

  const srcEndpoint = need("S3_ENDPOINT");
  if (srcEndpoint === dstEndpoint) {
    console.log("[r2] S3_ENDPOINT arata deja spre R2. Nimic de mutat.");
    return;
  }
  const srcBucket = process.env.S3_BUCKET ?? "appmaxing";
  const src = new s3.S3Client({
    endpoint: srcEndpoint,
    region: process.env.S3_REGION ?? "auto",
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") !== "false",
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: need("S3_ACCESS_KEY_ID"), secretAccessKey: need("S3_SECRET_ACCESS_KEY") },
  });

  // 1) bucket
  try {
    await dst.send(new s3.HeadBucketCommand({ Bucket: dstBucket }));
    console.log(`[r2] bucket ${dstBucket} exista`);
  } catch {
    console.log(`[r2] creez bucket-ul ${dstBucket}`);
    await dst.send(new s3.CreateBucketCommand({ Bucket: dstBucket }));
  }

  // 2) CORS pentru upload direct din browser (URL-uri semnate PUT) si redare video
  try {
    await dst.send(
      new s3.PutBucketCorsCommand({
        Bucket: dstBucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: ORIGINS,
              AllowedMethods: ["GET", "PUT", "HEAD"],
              AllowedHeaders: ["*"],
              ExposeHeaders: ["ETag", "Content-Length", "Content-Type"],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    );
    console.log(`[r2] CORS setat pentru ${ORIGINS.join(", ")}`);
  } catch (e) {
    console.warn(
      `[r2] nu am putut seta CORS (${(e as Error).message}). Seteaza-l din Cloudflare > R2 > bucket > Settings > CORS Policy.`,
    );
  }

  // 3) copiere (idempotenta: sare peste obiectele care exista deja cu aceeasi marime)
  let token: string | undefined;
  let copied = 0;
  let skipped = 0;
  let failed = 0;
  let bytes = 0;
  do {
    const page = await src.send(new s3.ListObjectsV2Command({ Bucket: srcBucket, ContinuationToken: token }));
    for (const obj of page.Contents ?? []) {
      const key = obj.Key!;
      if (key.endsWith("/") || key.endsWith(".emptyFolderPlaceholder")) continue;
      try {
        const head = await dst.send(new s3.HeadObjectCommand({ Bucket: dstBucket, Key: key })).catch(() => null);
        if (head && head.ContentLength === obj.Size) {
          skipped++;
          continue;
        }
        const got = await src.send(new s3.GetObjectCommand({ Bucket: srcBucket, Key: key }));
        const body = Buffer.from(await got.Body!.transformToByteArray());
        await dst.send(
          new s3.PutObjectCommand({ Bucket: dstBucket, Key: key, Body: body, ContentType: got.ContentType ?? undefined }),
        );
        copied++;
        bytes += body.length;
        console.log(`[r2] ${key} (${(body.length / 1e6).toFixed(1)} MB)`);
      } catch (e) {
        failed++;
        console.error(`[r2] EROARE ${key}: ${(e as Error).message}`);
      }
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);

  console.log(`[r2] gata: ${copied} copiate (${(bytes / 1e6).toFixed(1)} MB), ${skipped} existau deja, ${failed} erori`);
  if (failed) process.exit(1);

  // 4) optional: schimba .env.local pe R2
  if (sw) {
    const file = path.join(process.cwd(), ".env.local");
    let text = fs.readFileSync(file, "utf8");
    const set = (k: string, v: string) => {
      const re = new RegExp(`^#?\\s*${k}=.*$`, "m");
      text = re.test(text) ? text.replace(re, `${k}=${v}`) : `${text.trimEnd()}\n${k}=${v}\n`;
    };
    fs.copyFileSync(file, `${file}.supabase-backup`);
    set("STORAGE_DRIVER", "s3");
    set("S3_ENDPOINT", dstEndpoint);
    set("S3_REGION", "auto");
    set("S3_BUCKET", dstBucket);
    set("S3_ACCESS_KEY_ID", process.env.R2_ACCESS_KEY_ID!);
    set("S3_SECRET_ACCESS_KEY", process.env.R2_SECRET_ACCESS_KEY!);
    fs.writeFileSync(file, text);
    console.log("[r2] .env.local foloseste acum R2 (copie veche in .env.local.supabase-backup). Reporneste worker-ul.");
  }
}

main().catch((e) => {
  console.error("[r2] a esuat:", (e as Error).message);
  process.exit(1);
});
