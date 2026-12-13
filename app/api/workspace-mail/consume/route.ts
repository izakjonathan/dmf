import { consumeMailWake, managedMailQueueEnabled } from "@/lib/workspace-mail-queue";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!managedMailQueueEnabled()) return new Response(null, { status: 404 });
  return consumeMailWake(request);
}
