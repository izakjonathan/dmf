const largest = 3_000_000;

/** A picture someone chose, as base64 small enough to send. It is made smaller on the device first; `keep` sends a file that already fits as it is. */
export async function readPicture(file: File, { longest = 2000, quality = 0.88, keep = false } = {}) {
  const known = /^image\/(jpeg|png|webp)$/.test(file.type);
  let blob: Blob = file;
  if (!keep || !known || file.size > largest) try {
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
    do {
      blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((made) => made ? resolve(made) : reject(Error()), "image/jpeg", quality));
      quality -= 0.1;
    } while (blob.size > largest && quality > 0.5);
  } catch {
    if (!known) throw Error("This picture can’t be opened. Choose a JPG or PNG.");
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
