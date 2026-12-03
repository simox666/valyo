import { open } from "node:fs/promises";

/**
 * Sert un fichier MP3, réponses partielles (Range) comprises : Safari les exige pour lire un son.
 * 404 si le fichier a disparu.
 */
export async function audioResponse(request: Request, file: string, maxAge = 3600): Promise<Response> {
  let handle;
  try { handle = await open(file, "r"); } catch { return new Response("Introuvable", { status: 404 }); }
  try {
    const size = (await handle.stat()).size;
    const headers: Record<string, string> = {
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": `public, max-age=${maxAge}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    };
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
    let start = 0;
    let end = size - 1;
    let status = 200;
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), size - 1); }
      else { start = Math.max(size - Number(range[2]), 0); }
      if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      status = 206;
      headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }
    const length = end - start + 1;
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, start);
    headers["Content-Length"] = String(length);
    return new Response(new Uint8Array(buffer), { status, headers });
  } finally {
    await handle.close();
  }
}
