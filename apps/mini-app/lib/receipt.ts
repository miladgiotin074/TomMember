/** Prepares a receipt for upload: photos are resized and re-encoded, PDFs pass as they are. */

export const receiptMaxBytes = 1_500_000;
const maxSide = 1600;
const qualities = [0.82, 0.72, 0.6] as const;

export interface PreparedReceipt {
  readonly base64: string;
  readonly mime: string;
  readonly bytes: number;
  /** Object URL for an image preview, null for a PDF. Revoke it when done. */
  readonly previewUrl: string | null;
  readonly name: string;
}

export class ReceiptError extends Error {
  constructor(code: "receipt_invalid" | "receipt_too_large") {
    super(code);
    this.name = "ReceiptError";
  }
}

export async function prepareReceipt(file: File): Promise<PreparedReceipt> {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    if (file.size > receiptMaxBytes) {
      throw new ReceiptError("receipt_too_large");
    }
    return { base64: await toBase64(file), mime: "application/pdf", bytes: file.size, previewUrl: null, name: file.name };
  }
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new ReceiptError("receipt_invalid");
  }
  const blob = await shrink(file);
  if (blob.size > receiptMaxBytes) {
    throw new ReceiptError("receipt_too_large");
  }
  return {
    base64: await toBase64(blob),
    mime: blob.type || "image/jpeg",
    bytes: blob.size,
    previewUrl: URL.createObjectURL(blob),
    name: file.name,
  };
}

async function shrink(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // A format this WebView cannot decode: send the original if the server can read it.
    if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= receiptMaxBytes) {
      return file;
    }
    throw new ReceiptError("receipt_invalid");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) {
    bitmap.close();
    throw new ReceiptError("receipt_invalid");
  }
  // Transparent PNG screenshots would turn black as JPEG without a white backing.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  let smallest: Blob | null = null;
  for (const quality of qualities) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob === null) {
      continue;
    }
    smallest = blob;
    if (blob.size <= receiptMaxBytes) {
      return blob;
    }
  }
  // Keep the original when re-encoding did not help and it already fits.
  if (smallest === null || (file.size <= receiptMaxBytes && /^image\/(jpeg|png|webp)$/.test(file.type))) {
    return file;
  }
  return smallest;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new ReceiptError("receipt_invalid"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}
