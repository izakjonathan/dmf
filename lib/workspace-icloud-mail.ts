const uncertain = "iCloud did not confirm delivery. Check the original request before resending.";

export function icloudMailConfig() {
  const address = process.env.STAGEBOOK_MAIL_FROM?.trim();
  const password = process.env.STAGEBOOK_ICLOUD_APP_PASSWORD?.trim();
  if (!address || !/^[a-z0-9._+%-]+@(?:icloud|me|mac)\.com$/i.test(address) || !password) return null;
  return { address, password };
}

async function icloudTransport(config: NonNullable<ReturnType<typeof icloudMailConfig>>) {
  const { default: nodemailer } = await import("nodemailer"); // Only a request that sends mail loads it.
  return nodemailer.createTransport({
    host: "smtp.mail.me.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: config.address, pass: config.password },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
}

export async function verifyIcloudMail() {
  const config = icloudMailConfig();
  if (!config) return { authenticated: false as const, reason: "configuration" };
  const transport = await icloudTransport(config);
  try {
    await transport.verify();
    return { authenticated: true as const };
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    return { authenticated: false as const, reason: code === "EAUTH" ? "credentials" : "connection" };
  } finally {
    transport.close();
  }
}

export async function sendIcloudMail(message: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  attachment?: { filename: string; content: string };
}) {
  const config = icloudMailConfig();
  if (!config) return { status: "failed" as const, error: "The iCloud mail sender has not been configured." };
  const transport = await icloudTransport(config);
  try {
    const result = await transport.sendMail({
      from: { name: "Stagebook", address: config.address },
      to: { name: "", address: message.to },
      replyTo: message.replyTo,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachment ? [{
        filename: message.attachment.filename, content: Buffer.from(message.attachment.content, "base64"),
        contentType: "application/pdf",
      }] : [],
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (result.accepted.length === 1) return { status: "sent" as const };
    return { status: "uncertain" as const, error: uncertain };
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    const response = error instanceof Error && "responseCode" in error ? error.responseCode : undefined;
    if (typeof response === "number" && response >= 400 && response < 500)
      return { status: "pending" as const, error: "iCloud temporarily rejected the email. Delivery will be retried." };
    if (code === "EAUTH") return { status: "failed" as const, error: "iCloud rejected the app-specific password." };
    if (code === "EENVELOPE") return { status: "failed" as const, error: "iCloud rejected the sender or recipient address." };
    return { status: "uncertain" as const, error: uncertain };
  } finally {
    transport.close();
  }
}
