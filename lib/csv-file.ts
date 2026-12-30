/** A CSV file the browser saves. */
export const csvFile = (csv: BodyInit, name: string, headers?: Record<string, string>, charset = "utf-8") =>
  new Response(csv, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "text/csv; charset=" + charset,
      "Content-Disposition": `attachment; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
