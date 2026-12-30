/** Saves a file from the page, the way a download link does. */
export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** The name the server gave a file. */
export const sentName = (response: Response) => response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1];
