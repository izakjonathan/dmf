"use client";

import { useRef, useState, type ChangeEvent } from "react";

const longest = 2000, largest = 3_000_000;

/** Makes the picture smaller on the phone first, so it uploads quickly. The server draws it again anyway. */
async function readPicture(file: File) {
  let blob: Blob = file;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, longest / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((made) => made ? resolve(made) : reject(Error()), "image/jpeg", 0.88));
  } catch {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error("This picture can’t be opened. Choose a JPG or PNG.");
  }
  if (blob.size > largest) throw Error("This picture is too large. Choose a smaller one.");
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("This picture can’t be read. Try again."));
    reader.readAsDataURL(blob);
  });
  return text.slice(text.indexOf(",") + 1);
}

/** Add, replace or remove a band's picture. `onSave` gets the picture, or null to remove it, and throws when it fails. */
export function BandPictureEditor({ photo, note, onSave }: { photo?: string; note: string; onSave: (image: string | null) => Promise<void> }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function save(work: string, message: string, picture: () => Promise<string | null>) {
    if (busy) return;
    setBusy(work);
    setError("");
    setDone("");
    try {
      await onSave(await picture());
      setDone(message);
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setBusy("");
    }
  }
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void save("Uploading…", "Picture saved.", () => readPicture(file));
  }

  return (
    <div className="picture-editor">
      {photo && <img src={"/api/band-picture/" + photo} alt="The band’s picture" />}
      <p>{note}</p>
      <div className="picture-actions">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a picture" style={{ display: "none" }} onChange={choose} />
        <button type="button" className="desk-soft" disabled={Boolean(busy)} onClick={() => input.current?.click()}>{busy || (photo ? "Replace picture" : "Add a picture")}</button>
        {photo && <button type="button" className="desk-soft" disabled={Boolean(busy)}
          onClick={() => { if (confirm("Remove this picture? The page shows the gradient again.")) void save("Removing…", "Picture removed.", async () => null); }}>Remove</button>}
        {photo && <a className="desk-soft" href={"/api/band-picture/" + photo} download="band-picture.jpg">Download</a>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p role="status" className={done ? undefined : "sr-only"}>{done}</p>
    </div>
  );
}
