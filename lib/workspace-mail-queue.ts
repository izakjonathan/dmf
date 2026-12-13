import { createHmac, timingSafeEqual } from "node:crypto";
import { QueueClient } from "@vercel/queue";
import { dispatchDatabaseMail } from "./workspace-db-mail.ts";

const topic = "stagebook-mail";
const retentionSeconds = 7200;
const queue = new QueueClient({ region: "fra1" });
type Wake = { purpose: "drain" | "probe"; until: number; proof: string };
export type MailContinuation = { morePending: boolean; resumeAfterSeconds: number };

export function managedMailQueueEnabled() {
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production" &&
    process.env.STAGEBOOK_STORAGE === "postgres" && Boolean(process.env.CRON_SECRET);
}

// The wake-up proof uses a key derived from CRON_SECRET, not CRON_SECRET itself, so the
// scheduler credential is never reused as a signing key.
function proofFor(purpose: Wake["purpose"], until: number, secret: string) {
  const key = createHmac("sha256", secret).update("stagebook-mail-queue-key-v1").digest();
  return createHmac("sha256", key).update(`stagebook-mail-queue:${purpose}:${until}`).digest();
}

export async function publishMailWake(purpose: Wake["purpose"], delaySeconds = 0) {
  const secret = process.env.CRON_SECRET;
  if (!managedMailQueueEnabled() || !secret) throw Error("The managed email queue is unavailable.");
  const now = Date.now();
  const until = now + retentionSeconds * 1000;
  const proof = proofFor(purpose, until, secret).toString("hex");
  await queue.send(topic, { purpose, until, proof } satisfies Wake, {
    retentionSeconds, delaySeconds,
    ...(purpose === "drain" && { idempotencyKey: `mail-${Math.floor((now + delaySeconds * 1000) / 5000)}` }),
  });
}

function validWake(message: unknown): message is Wake {
  if (!message || typeof message !== "object") return false;
  const { purpose, until, proof } = message as Partial<Wake>;
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && (purpose === "drain" || purpose === "probe") && typeof until === "number" &&
    Number.isSafeInteger(until) && until > Date.now() && typeof proof === "string" && /^[a-f0-9]{64}$/.test(proof) &&
    timingSafeEqual(Buffer.from(proof, "hex"), proofFor(purpose, until, secret)));
}

class MoreEmailPending extends Error {
  readonly seconds: number;
  constructor(seconds: number) {
    super("More email is queued.");
    this.seconds = seconds;
  }
}

export const consumeMailWake = queue.handleCallback(async message => {
  if (!validWake(message)) return;
  if (message.purpose === "probe") {
    console.info("Stagebook mail queue probe processed.");
    return;
  }
  const result = await dispatchDatabaseMail(undefined, { maxSteps: 24, maxMs: 35_000 });
  if (result.morePending) throw new MoreEmailPending(Math.max(1, result.resumeAfterSeconds));
}, { retry: (error, meta) => error instanceof MoreEmailPending
  ? { afterSeconds: error.seconds }
  : { afterSeconds: Math.min(300, 30 * meta.deliveryCount) } });

export async function continueMailWork(plan: MailContinuation, bookingId?: string) {
  if (!plan.morePending) return;
  try {
    if (managedMailQueueEnabled()) {
      await publishMailWake("drain", plan.resumeAfterSeconds);
      return;
    }
  } catch {
    console.warn("Stagebook could not wake the managed mail queue.");
  }
  if (plan.resumeAfterSeconds === 0)
    await dispatchDatabaseMail(bookingId, { maxSteps: 16, maxMs: 30_000 });
}
