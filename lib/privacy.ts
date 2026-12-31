import { privacyNoticeVersion } from "./privacy-notice.ts";
import { z } from "zod";


const acknowledged = z.literal("on", { error: "Acknowledge the privacy notice to continue." });

export type PrivacyAcknowledgement = {
  version: string;
  acknowledgedAt: string;
};

export function acknowledgePrivacy(value: unknown): PrivacyAcknowledgement {
  acknowledged.parse(value);
  return {
    version: privacyNoticeVersion,
    acknowledgedAt: new Date().toISOString(),
  };
}
