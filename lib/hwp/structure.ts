import * as CFB from 'cfb'
import { inflateSync } from 'fflate'
import { tr } from '@/lib/i18n'

/** HWP 5.0 파일의 머리 정보와 본문 기록(레코드)을 직접 읽습니다. 엔진과 별개로 확인하기 위한 것입니다. */
const PARA_HEADER = 66
const LIST_HEADER = 72
const COMPRESSED = 1
const DISTRIBUTION = 1 << 2

const isCompoundFile = (bytes: Uint8Array) => bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
const content = (entry: CFB.CFB$Entry | null) => (entry ? new Uint8Array(entry.content as ArrayLike<number>) : null)
const flagsOf = (file: CFB.CFB$Container) => {
  const header = content(CFB.find(file, 'FileHeader'))
  return header && header.length >= 40 ? new DataView(header.buffer).getUint32(36, true) : 0
}

/** HWP로 내보내고 구조를 확인합니다. */
export function exportCheckedHwp(doc: { exportHwp(): Uint8Array }): Uint8Array {
  const bytes = doc.exportHwp()
  assertHwpStructure(bytes)
  return bytes
}

/** 작성자가 배포용으로 잠근 문서인지. 엔진은 이런 문서도 풀어서 열기 때문에 먼저 확인합니다. */
export function isDistributionHwp(bytes: Uint8Array): boolean {
  if (!isCompoundFile(bytes)) return false
  try {
    return (flagsOf(CFB.read(bytes, { type: 'array' })) & DISTRIBUTION) !== 0
  } catch {
    return false
  }
}

/**
 * 저장할 HWP의 문단 목록이 규격대로 놓였는지 확인합니다. 목록 머리와 그 문단은 같은 단계여야 합니다.
 * 엔진이 '숨은 설명'을 한 단계 깊게 써서, 두잇고에서는 열리지만 다른 프로그램은 읽지 못하는 파일이 만들어집니다.
 */
export function assertHwpStructure(bytes: Uint8Array): void {
  const file = CFB.read(bytes, { type: 'array' })
  const compressed = (flagsOf(file) & COMPRESSED) !== 0
  file.FullPaths.forEach((path, index) => {
    if (!/\/BodyText\/Section\d+$/.test(path)) return
    const raw = content(file.FileIndex[index])!
    const data = compressed ? inflateSync(raw) : raw
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    let list = -1
    for (let at = 0; at + 4 <= data.length; ) {
      const head = view.getUint32(at, true)
      const [tag, level] = [head & 1023, (head >>> 10) & 1023]
      let size = head >>> 20
      at += 4
      if (size === 4095) { size = view.getUint32(at, true); at += 4 }
      if (tag === PARA_HEADER && list >= 0 && level !== list) throw new Error(tr("이 문서에는 HWP로 저장하면 파일이 손상될 수 있는 요소(숨은 설명 등)가 있어 저장을 멈췄습니다. HWPX나 PDF로 저장해 주세요."))
      list = tag === LIST_HEADER ? level : -1
      at += size
    }
  })
}
