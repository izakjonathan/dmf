/** Asks Stagebook's own server. With a body it sends something. When it fails, the error says what the server said, or `otherwise`. */
export async function request(url: string, body?: object, otherwise = "Try again.") {
  const response = await fetch(url, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  const result = await response.json();
  if (!response.ok) throw Error(result.error || otherwise);
  return result;
}
