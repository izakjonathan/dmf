import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import { icloudMailConfig, sendIcloudMail, verifyIcloudMail } from "../lib/workspace-icloud-mail.ts";

test("iCloud mail requires an Apple address and app password and uses authenticated STARTTLS", async (t) => {
  const priorFrom = process.env.STAGEBOOK_MAIL_FROM;
  const priorPassword = process.env.STAGEBOOK_ICLOUD_APP_PASSWORD;
  t.after(() => {
    if (priorFrom === undefined) delete process.env.STAGEBOOK_MAIL_FROM;
    else process.env.STAGEBOOK_MAIL_FROM = priorFrom;
    if (priorPassword === undefined) delete process.env.STAGEBOOK_ICLOUD_APP_PASSWORD;
    else process.env.STAGEBOOK_ICLOUD_APP_PASSWORD = priorPassword;
  });

  process.env.STAGEBOOK_MAIL_FROM = "fixture@icloud.com";
  delete process.env.STAGEBOOK_ICLOUD_APP_PASSWORD;
  assert.equal(icloudMailConfig(), null);
  process.env.STAGEBOOK_ICLOUD_APP_PASSWORD = "fixture-app-password";
  process.env.STAGEBOOK_MAIL_FROM = "fixture@example.test";
  assert.equal(icloudMailConfig(), null);
  process.env.STAGEBOOK_MAIL_FROM = "fixture@icloud.com";

  let outcome: "sent" | "auth" | "timeout" | "temporary" = "sent";
  let closed = 0;
  let sends = 0;
  const create = t.mock.method(nodemailer, "createTransport", () => ({
    verify: async () => {
      if (outcome === "auth") throw Object.assign(Error("mock credential error"), { code: "EAUTH" });
      return true;
    },
    sendMail: async (message: { from: { address: string }; to: { address: string }; attachments: { content: Buffer }[] }) => {
      sends++;
      assert.equal(message.from.address, "fixture@icloud.com");
      assert.equal(message.to.address, "booking@example.test");
      assert.equal(message.attachments[0].content.toString(), "fixture PDF");
      if (outcome === "auth") throw Object.assign(Error("mock credential error"), { code: "EAUTH" });
      if (outcome === "temporary") throw Object.assign(Error("mock recipient rejection"), { code: "EENVELOPE", responseCode: 451 });
      if (outcome === "timeout") throw Object.assign(Error("mock socket timeout"), { code: "ETIMEDOUT" });
      return { accepted: ["booking@example.test"] };
    },
    close: () => { closed++; },
  }));

  const message = {
    to: "booking@example.test", subject: "Fixture", text: "Fictional booking",
    attachment: { filename: "Contract.pdf", content: Buffer.from("fixture PDF").toString("base64") },
  };
  assert.deepEqual(await sendIcloudMail(message), { status: "sent" });
  const config = create.mock.calls[0].arguments[0];
  assert.partialDeepStrictEqual(config, {
    host: "smtp.mail.me.com", port: 587, requireTLS: true,
    auth: { user: "fixture@icloud.com" },
  });

  outcome = "auth";
  assert.equal((await sendIcloudMail(message)).status, "failed");
  outcome = "timeout";
  const result = await sendIcloudMail(message);
  assert.equal(result.status, "uncertain");
  assert.doesNotMatch(result.error ?? "", /mock socket timeout/);
  outcome = "sent";
  assert.deepEqual(await verifyIcloudMail(), { authenticated: true });
  outcome = "auth";
  assert.deepEqual(await verifyIcloudMail(), { authenticated: false, reason: "credentials" });
  outcome = "temporary";
  assert.equal((await sendIcloudMail(message)).status, "pending");
  assert.equal(sends, 4);
  assert.equal(closed, 6);
});
