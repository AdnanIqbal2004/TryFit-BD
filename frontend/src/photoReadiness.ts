import { useEffect, useState } from 'react'

export type UploadLimits = { max_bytes: number; min_width: number; min_height: number; max_pixels: number }

export const defaultUploadLimits: UploadLimits = {
  max_bytes: 10 * 1024 * 1024,
  min_width: 256,
  min_height: 256,
  max_pixels: 40_000_000,
}

type Readiness = {
  file: File
  previewUrl?: string
  format?: 'JPG' | 'PNG'
  width?: number
  height?: number
  error?: string
}

export function usePhotoReadiness(file: File | null, maxBytes: number) {
  const [result, setResult] = useState<Readiness | null>(null)

  useEffect(() => {
    if (!file) return
    let active = true
    let previewUrl: string | undefined

    async function inspect(imageFile: File): Promise<Readiness> {
      const signature = new Uint8Array(await imageFile.slice(0, 8).arrayBuffer())
      const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signature[index] === byte)
      const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255
      if (!png && !jpeg) return { file: imageFile, error: 'Choose a readable JPG or PNG image.' }
      if (!active) return { file: imageFile }
      previewUrl = URL.createObjectURL(imageFile)
      const image = new Image()
      image.src = previewUrl
      await image.decode()
      return {
        file: imageFile, previewUrl, format: png ? 'PNG' : 'JPG',
        width: image.naturalWidth, height: image.naturalHeight,
      }
    }

    if (file.size && file.size <= maxBytes) {
      void inspect(file)
        .then(value => { if (active) setResult(value) })
        .catch(() => { if (active) setResult({ file, error: 'This image could not be opened. Try another JPG or PNG.' }) })
    }
    return () => {
      active = false
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [file, maxBytes])

  return file && result?.file === file ? result : null
}

export function readinessError(file: File | null, result: Readiness | null, limits: UploadLimits) {
  if (!file) return ''
  if (!file.size) return 'This file is empty.'
  if (file.size > limits.max_bytes) return `Choose an image up to ${limits.max_bytes / (1024 * 1024)} MB.`
  if (result?.error) return result.error
  if (result?.width === undefined || result.height === undefined) return ''
  if (result.width < limits.min_width || result.height < limits.min_height) {
    return `Choose an image at least ${limits.min_width} × ${limits.min_height} px.`
  }
  if (result.width * result.height > limits.max_pixels) return 'This image has too many pixels. Try a smaller version.'
  return ''
}
