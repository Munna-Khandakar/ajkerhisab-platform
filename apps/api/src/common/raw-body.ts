import { PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';

/**
 * Read a request body as bytes, for the few routes that take a file instead of JSON (the
 * global parser reads only `application/json`, up to 100 kB). The content type must be one of
 * `types`; more than `limit` bytes is refused with 413 before or while reading.
 */
export async function readRawBody(
  req: IncomingMessage,
  { limit, types }: { limit: number; types: readonly string[] },
): Promise<Buffer> {
  const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
  if (!types.includes(type)) {
    throw new UnsupportedMediaTypeException({
      message: `Send the file as ${types.join(' or ')}.`,
      code: 'unsupported_media_type',
    });
  }
  const tooLarge = () =>
    new PayloadTooLargeException({
      message: `The file is larger than ${Math.floor(limit / 1024)} KB.`,
      code: 'file_too_large',
    });
  if (Number(req.headers['content-length'] ?? 0) > limit) throw tooLarge();

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
