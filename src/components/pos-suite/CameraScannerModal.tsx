import { useEffect, useRef, useState } from 'react'

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]>
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorLike
  }
}

export function CameraScannerModal({
  onDetected,
  onClose,
}: {
  onDetected: (barcode: string) => void
  onClose: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [continuous, setContinuous] = useState(false)
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: '', at: 0 })

  useEffect(() => {
    let stream: MediaStream | null = null
    let rafId = 0
    let active = true

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera API is not available in this browser (requires HTTPS or localhost).')
        return
      }
      if (!window.BarcodeDetector) {
        setError(
          'Live camera BarcodeDetector is not supported in this browser. Use Chrome/Edge/Android or a Bluetooth/USB scanner.',
        )
        return
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (!active || !videoRef.current) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        videoRef.current.srcObject = stream
        await videoRef.current.play()

        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        })

        const tick = async () => {
          if (!active || !videoRef.current) return
          if (videoRef.current.readyState >= 2) {
            try {
              const results = await detector.detect(videoRef.current)
              const raw = results[0]?.rawValue?.trim()
              if (raw) {
                const now = Date.now()
                // Debounce duplicate reads within 1.5s
                if (raw !== lastCodeRef.current.code || now - lastCodeRef.current.at > 1500) {
                  lastCodeRef.current = { code: raw, at: now }
                  onDetected(raw)
                  if (!continuous) {
                    onClose()
                    return
                  }
                }
              }
            } catch {
              // ignore frame decode errors
            }
          }
          rafId = requestAnimationFrame(tick)
        }
        rafId = requestAnimationFrame(tick)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to access camera.')
      }
    }

    start()
    return () => {
      active = false
      cancelAnimationFrame(rafId)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [continuous, onClose, onDetected])

  return (
    <div className="pos-modal-backdrop" onClick={onClose}>
      <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>Camera Barcode Scanner</h3>
        {error ? (
          <div style={{ background: '#fef2f2', color: '#991b1b', padding: '0.75rem', borderRadius: '8px', fontSize: '0.88rem' }}>
            {error}
          </div>
        ) : (
          <div style={{ position: 'relative', borderRadius: '8px', overflow: 'hidden', background: '#0f172a' }}>
            <video ref={videoRef} playsInline muted style={{ width: '100%', display: 'block', maxHeight: '300px', objectFit: 'cover' }} />
            <div
              style={{
                position: 'absolute',
                inset: '22% 12%',
                border: '2px solid #22c55e',
                borderRadius: '8px',
                pointerEvents: 'none',
              }}
            />
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.85rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
            <input type="checkbox" checked={continuous} onChange={(e) => setContinuous(e.target.checked)} />
            Keep open for multi-scan
          </label>
          <button type="button" className="pos-btn pos-btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
