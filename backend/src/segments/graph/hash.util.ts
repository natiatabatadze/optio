import * as crypto from 'crypto'

export function hashSegments(segments: any[]) {
  return crypto
    .createHash('md5')
    .update(JSON.stringify(segments))
    .digest('hex')
}