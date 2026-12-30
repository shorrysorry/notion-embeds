import decodeHeic from 'heic-decode'
import sharp, { type Sharp } from 'sharp'

/** 위젯 창 너비(480px)의 두 배 남짓. 선명한 화면에서도 충분하다. */
const MAX_SIDE = 1200
const MAX_BYTES = 40 * 1024 * 1024

/** 아이폰 사진(HEIC)인지 파일 머리말로 확인한다 */
function isHeic(image: Buffer): boolean {
  return image.toString('latin1', 4, 8) === 'ftyp' && /^(hei|hev|mif1|msf1)/.test(image.toString('latin1', 8, 12))
}

/**
 * 공개할 사진으로 바꾼다. 방향을 바로 세우고, 줄이고, WebP로 저장한다.
 * sharp는 따로 시키지 않으면 위치, 기기, 촬영 시각 같은 메타데이터를 옮기지 않는다.
 */
export async function toPublicPhoto(image: Buffer): Promise<Buffer> {
  let source: Sharp
  if (isHeic(image)) {
    // sharp의 배포본은 HEIC를 풀지 못한다. 방향은 디코더가 적용한다.
    const { width, height, data } = await decodeHeic({ buffer: image })
    source = sharp(data, { raw: { width, height, channels: 4 } })
  } else {
    source = sharp(image).rotate()
  }
  return source.resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
}

export async function download(url: string, signal: AbortSignal): Promise<Buffer> {
  const response = await fetch(url, { signal })
  if (!response.ok || Number(response.headers.get('Content-Length')) > MAX_BYTES) {
    await response.body?.cancel()
    throw new Error('Download failed')
  }
  const image = Buffer.from(await response.arrayBuffer())
  if (image.length === 0 || image.length > MAX_BYTES) throw new Error('Download failed')
  return image
}
