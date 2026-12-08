import { randomUUID } from "crypto";

export const MAX_REPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_LOGO_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

type AllowedFileSpec = {
  mimeType: string;
  extensions: string[];
  canonicalExt: string;
};

const REPORT_SPECS: AllowedFileSpec[] = [
  { mimeType: "application/pdf", extensions: ["pdf"], canonicalExt: "pdf" },
  { mimeType: "image/png", extensions: ["png"], canonicalExt: "png" },
  { mimeType: "image/jpeg", extensions: ["jpg", "jpeg"], canonicalExt: "jpg" },
  { mimeType: "image/webp", extensions: ["webp"], canonicalExt: "webp" },
];

const LOGO_SPECS: AllowedFileSpec[] = REPORT_SPECS.filter(
  (s) => s.mimeType !== "application/pdf"
);

function matchesMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === "application/pdf") {
    return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (mimeType === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === "image/jpeg") {
    return (
      buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
    );
  }
  if (mimeType === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function validateUploadedFile(
  file: File,
  options: { kind: "report" | "logo" }
): Promise<{
  buffer: Buffer;
  mimeType: string;
  canonicalExt: string;
  safeDisplayName: string;
  sizeBytes: number;
}> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Invalid file payload.");
  }

  const maxBytes =
    options.kind === "logo" ? MAX_LOGO_FILE_BYTES : MAX_REPORT_FILE_BYTES;
  if (file.size <= 0) {
    throw new Error("Uploaded file cannot be empty.");
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`File exceeds maximum allowed size (${limitMb} MB).`);
  }

  const rawName = (file.name || "file").split(/[/\\]/).pop() || "file";
  const ext = rawName.includes(".")
    ? rawName.split(".").pop()!.toLowerCase()
    : "";
  const specs = options.kind === "logo" ? LOGO_SPECS : REPORT_SPECS;

  const spec = specs.find(
    (s) =>
      s.mimeType === (file.type || "").toLowerCase() &&
      s.extensions.includes(ext)
  );
  if (!spec) {
    const allowedText =
      options.kind === "logo"
        ? "PNG, JPG, or WEBP"
        : "PDF, PNG, JPG, or WEBP";
    throw new Error(`Unsupported file type. Allowed formats: ${allowedText}.`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesMagicBytes(buffer, spec.mimeType)) {
    throw new Error(
      "File content does not match its declared file extension/type."
    );
  }

  const safeDisplayName =
    rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) ||
    `document.${spec.canonicalExt}`;

  return {
    buffer,
    mimeType: spec.mimeType,
    canonicalExt: spec.canonicalExt,
    safeDisplayName,
    sizeBytes: buffer.length,
  };
}

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]+$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_-]+\.[a-z0-9]{2,5}$/;
const RESERVED_PATIENT_SEGMENTS = new Set([
  "lab-reports",
  "clinic",
  "public-assets",
  "reports",
  "admin",
]);

function assertSafeKeySegment(segment: string, label = "storage key segment"): string {
  const raw = segment ?? "";
  if (
    !raw ||
    raw.includes("..") ||
    raw.includes("/") ||
    raw.includes("\\") ||
    raw.includes("\0") ||
    !SAFE_SEGMENT_RE.test(raw)
  ) {
    throw new Error(`Invalid ${label}.`);
  }
  return raw;
}

export function buildSafeStorageKey(
  prefixParts: string[],
  canonicalExt: string
): string {
  const safeSegments = prefixParts.map((part) => assertSafeKeySegment(part));
  const safeExt = assertSafeKeySegment(canonicalExt, "file extension").toLowerCase();
  return `${safeSegments.join("/")}/${Date.now()}_${randomUUID()}.${safeExt}`;
}

export function buildPatientReportStorageKey(
  patientId: string,
  canonicalExt: string
): string {
  const cleanId = assertSafeKeySegment(patientId, "patient storage identifier");
  if (RESERVED_PATIENT_SEGMENTS.has(cleanId.toLowerCase())) {
    throw new Error("Invalid reserved patient storage identifier.");
  }
  return buildSafeStorageKey([cleanId], canonicalExt);
}

export function buildLabReportStorageKey(
  patientId: string,
  canonicalExt: string
): string {
  const cleanId = assertSafeKeySegment(patientId, "patient storage identifier");
  if (RESERVED_PATIENT_SEGMENTS.has(cleanId.toLowerCase())) {
    throw new Error("Invalid reserved patient storage identifier.");
  }
  return buildSafeStorageKey(["lab-reports", cleanId], canonicalExt);
}

export function assertSafeStoragePath(storagePath: string): string {
  const trimmed = (storagePath || "").trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.endsWith("/") ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0") ||
    trimmed.includes("?") ||
    trimmed.includes("#") ||
    trimmed.includes("%")
  ) {
    throw new Error("Invalid report storage path.");
  }

  const parts = trimmed.split("/");
  if (parts.length < 2 || parts.length > 3) {
    throw new Error("Invalid report storage path.");
  }

  for (let i = 0; i < parts.length - 1; i++) {
    assertSafeKeySegment(parts[i], "report folder segment");
  }
  if (!SAFE_FILENAME_RE.test(parts[parts.length - 1])) {
    throw new Error("Invalid report storage filename.");
  }

  return trimmed;
}
