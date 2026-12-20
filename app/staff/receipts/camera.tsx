'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ScanLine, X } from 'lucide-react';
import { findPaper } from './photo';
import type { Paper } from './scan';
import styles from './receipts.module.css';

type Props = {
  onCapture: (frame: HTMLCanvasElement) => void;
  onClose: () => void;
  onNative: () => void;
};

export function ReceiptCamera({ onCapture, onClose, onNative }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'starting' | 'ready' | 'failed'>('starting');
  const [paper, setPaper] = useState<Paper>();
  useEffect(() => {
    const player = video.current!,
      modal = dialog.current!;
    const sample = document.createElement('canvas');
    let active = true;
    let timer: number | undefined;
    let stream: MediaStream | undefined;
    function stop() {
      active = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      player.srcObject = null;
      sample.width = sample.height = 0;
    }
    function failed() {
      if (!active) return;
      stop();
      setPaper(undefined);
      setStatus('failed');
    }
    function inspect() {
      if (!active) return;
      if (player.readyState >= 2 && player.videoWidth) {
        setStatus('ready');
        try {
          setPaper(findPaper(player, sample));
        } catch {
          setPaper(undefined);
        }
      }
      timer = window.setTimeout(inspect, 175);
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
        {status === 'ready' &&
          (paper ? (
            <svg
              viewBox={`0 0 ${paper.width} ${paper.height}`}
              preserveAspectRatio="xMidYMid meet"
              aria-hidden
            >
              <polygon
                points={paper.corners.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="#78ffbd"
                strokeWidth="2.5"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {paper.corners.map(({ x, y }, i) => (
                <circle key={i} cx={x} cy={y} r={3.6} fill="#78ffbd" stroke="#174736" />
              ))}
            </svg>
          ) : (
            <div className={styles.guide} aria-hidden />
          ))}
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
