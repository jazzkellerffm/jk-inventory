'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ScanLine, X } from 'lucide-react';
import { findPaper } from './photo';
import type { Paper } from './scan';
import styles from './receipts.module.css';

type Props = {
  onCapture: (frame: HTMLCanvasElement, outline?: Paper) => void;
  onClose: () => void;
  onNative: () => void;
};

export function ReceiptCamera({ onCapture, onClose, onNative }: Props) {
  const frameInUse = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  // Pair the visible outline with the exact frame sampled for it.
  const detected = useRef<{ frame: HTMLCanvasElement; outline: Paper; time: number } | null>(null);
  const [status, setStatus] = useState<'starting' | 'ready' | 'failed'>('starting');
  const [paper, setPaper] = useState<Paper>();
  useEffect(() => {
    const player = video.current!,
      modal = dialog.current!;
    const sample = document.createElement('canvas');
    const frame = document.createElement('canvas');
    const context = frame.getContext('2d', { alpha: false });

    let active = true;
    let timer: number | undefined;
    let stream: MediaStream | undefined;
    function stop() {
      active = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      player.srcObject = null;
      sample.width = sample.height = 0;
      if (detected.current?.frame === frame) detected.current = null;
      if (!frameInUse.current) frame.width = frame.height = 0;
    }
    function failed() {
      if (!active) return;
      stop();
      setPaper(undefined);
      setStatus('failed');
    }
    function inspect() {
      if (!active) return;
      if (frameInUse.current) return;
      const start = performance.now();
      let outline: Paper | undefined;
      if (player.readyState >= 2 && player.videoWidth && player.videoHeight) {
        setStatus('ready');
        try {
          if (context) {
            const scale = Math.min(1, 2880 / Math.max(player.videoWidth, player.videoHeight));
            const width = Math.round(player.videoWidth * scale),
              height = Math.round(player.videoHeight * scale);
            if (frame.width !== width || frame.height !== height) {
              frame.width = width;
              frame.height = height;
            }
            context.drawImage(player, 0, 0, width, height);
            outline = findPaper(frame, sample);
          }
        } catch {
          /* The full photo is still available if inspection fails. */
        }
      }
      detected.current = outline ? { frame, outline, time: start } : null;
      setPaper(outline);
      timer = window.setTimeout(inspect, Math.max(32, 100 - (performance.now() - start)));
    }
    async function start() {
      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
        });
        if (!active) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = camera;
        camera.getVideoTracks()[0].addEventListener('ended', failed, { once: true });
        player.srcObject = stream;
        await player.play();
        inspect();
      } catch {
        failed();
      }
    }
    function leave() {
      stop();
      onClose();
    }
    function hide() {
      if (document.hidden) leave();
    }
    modal.showModal();
    // Avoid a second permission request on development-mode remounts.
    timer = window.setTimeout(start, 0);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      stop();
      modal.close();
    };
  }, [onClose]);

  function capture() {
    const player = video.current;
    if (!player?.videoWidth || !player.videoHeight || player.readyState < 2) return;
    const match = detected.current;
    if (match && match.outline === paper && performance.now() - match.time < 250) {
      frameInUse.current = true;
      onCapture(match.frame, match.outline);
      return;
    }
    const frame = document.createElement('canvas');
    const scale = Math.min(1, 2880 / Math.max(player.videoWidth, player.videoHeight));
    frame.width = Math.round(player.videoWidth * scale);
    frame.height = Math.round(player.videoHeight * scale);
    try {
      const ctx = frame.getContext('2d', { alpha: false });
      if (!ctx) throw new Error();
      // The guide lives in a separate SVG. Only the camera pixels are sent on.
      ctx.drawImage(player, 0, 0, frame.width, frame.height);
      onCapture(frame);
    } catch {
      onClose();
    }
  }

  const points = paper?.corners.map((p) => p.x + ',' + p.y).join(' ');
  return (
    <dialog className={styles.camera} ref={dialog} onCancel={onClose} aria-label="Beleg fotografieren">
      <div className={styles.cameraHead}>
        <button type="button" onClick={onClose} aria-label="Kamera schließen">
          <X size={24} />
        </button>
        <strong>Beleg fotografieren</strong>
      </div>
      <div className={styles.viewfinder}>
        <video ref={video} muted playsInline autoPlay aria-label="Kamerabild" />
        {status === 'ready' && paper && (
          <svg viewBox={`0 0 ${paper.width} ${paper.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
            <path
              fill="#071c18"
              fillOpacity=".34"
              fillRule="evenodd"
              d={`M0 0H${paper.width}V${paper.height}H0Z M${points}Z`}
            />
            <polygon
              points={points}
              fill="none"
              stroke="#103f32"
              strokeWidth="6"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <polygon
              points={points}
              fill="none"
              stroke="#83ffac"
              strokeWidth="3.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {paper.corners.map(({ x, y }, i) => (
              <circle key={i} cx={x} cy={y} r={4.6} fill="#83ffac" stroke="#103f32" strokeWidth="1.5" />
            ))}
          </svg>
        )}
        {status !== 'ready' && (
          <div role="status">
            {status === 'starting'
              ? 'Kamera wird geöffnet …'
              : 'Live-Kamera nicht verfügbar. Verwende die Handykamera oder wähle ein Foto.'}
          </div>
        )}
      </div>
      <div className={styles.controls}>
        {status === 'ready' && (
          <>
            <div role="status" className={paper ? styles.found : ''}>
              {paper ? (
                <>
                  <CheckCircle2 size={19} /> Bon erkannt · Jetzt auslösen
                </>
              ) : (
                <>
                  <ScanLine size={19} /> Alle vier Ecken ins Bild nehmen
                </>
              )}
            </div>
            <button type="button" className={styles.shutter} aria-label="Foto aufnehmen" onClick={capture} />
          </>
        )}
        <button type="button" onClick={onNative}>
          Handykamera verwenden
        </button>
      </div>
    </dialog>
  );
}
