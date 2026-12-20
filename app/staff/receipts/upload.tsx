'use client';

import Image from 'next/image';
import { flushSync } from 'react-dom';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, FileText, Images, LoaderCircle, Upload } from 'lucide-react';
import { maxReceiptBytes } from '@/lib/staff/receipt-limits';
import type { Paper } from './scan';
import { preparePhoto } from './photo';
import { ReceiptCamera } from './camera';
import styles from './receipts.module.css';

type Receipt = { data: Blob; preview?: string; scan?: { data: Blob; preview: string }; name: string };
type Phase = 'idle' | 'reading' | 'sending' | 'done';

export function ReceiptUpload() {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [receipt, setReceipt] = useState<Receipt>();
  const [live, setLive] = useState(false);
  const [original, setOriginal] = useState(false);
  const closeCamera = useCallback(() => setLive(false), []);
  const selected = original ? receipt : (receipt?.scan ?? receipt);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const sending = useRef(false);
  const busy = phase === 'reading' || phase === 'sending';
  useEffect(() => {
    const url = receipt?.preview;
    return () => {
      if (url) URL.revokeObjectURL(url);
      if (receipt?.scan) URL.revokeObjectURL(receipt.scan.preview);
    };
  }, [receipt]);

  function openCamera() {
    setError('');
    if (
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof HTMLDialogElement !== 'undefined' &&
      typeof HTMLDialogElement.prototype.showModal === 'function'
    )
      setLive(true);
    else camera.current?.click();
  }

  async function photo(source: File | HTMLCanvasElement, outline?: Paper) {
    closeCamera();
    setPhase('reading');
    try {
      const { original, scan } = await preparePhoto(source, outline);
      setOriginal(false);
      setReceipt({
        data: original,
        preview: URL.createObjectURL(original),
        name: 'Belegfoto',
        scan: scan ? { data: scan, preview: URL.createObjectURL(scan) } : undefined,
      });
    } catch {
      setError(
        'Das Bild konnte nicht geöffnet werden. Bitte fotografiere den Bon erneut oder wähle ein PDF.',
      );
    } finally {
      setPhase('idle');
    }
  }

  function reset() {
    setError('');
    setReceipt(undefined);
    setPhase('idle');
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setError('');
    if (!file.size) return setError('Die Datei ist leer. Bitte wähle einen anderen Beleg.');
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (pdf && file.size > maxReceiptBytes)
      return setError(
        'Das PDF ist größer als 3,5 MB. Bitte wähle ein kleineres PDF oder fotografiere den Beleg.',
      );
    if (!pdf && file.size > 32_000_000)
      return setError('Das Foto ist zu groß. Bitte nimm ein neues Foto auf.');
    if (pdf) setReceipt({ data: file.slice(0, file.size, 'application/pdf'), name: file.name });
    else await photo(file);
  }

  async function submit() {
    if (!selected || sending.current) return;
    sending.current = true;
    setError('');
    setPhase('sending');
    try {
      const response = await fetch('/api/staff/receipts', {
        method: 'POST',
        body: selected.data,
        headers: { 'X-JK-Receipt': '1' },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(48_000),
      });
      if (response.status === 204) {
        setReceipt(undefined);
        setPhase('done');
        return;
      }
      if (response.status === 401) {
        window.location.assign('/staff?next=receipts');
        return;
      }
      if (response.status === 413) setError('Datei zu groß. Bitte wähle ein kleineres PDF oder ein Foto.');
      else if ([400, 415, 422].includes(response.status))
        setError('Bitte wähle ein lesbares Foto oder ein PDF ohne Passwort.');
      else throw new Error();
    } catch {
      setError('Der Upload wurde nicht bestätigt. Bitte prüfe die Verbindung und versuche es erneut.');
    } finally {
      sending.current = false;
      setPhase((p) => (p === 'sending' ? 'idle' : p));
    }
  }

  return (
    <section className={styles.card} aria-busy={busy}>
      {live && (
        <ReceiptCamera
          onClose={closeCamera}
          onCapture={photo}
          onNative={() => {
            flushSync(closeCamera);
            camera.current?.click();
          }}
        />
      )}
      <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={pick} />
      <input
        hidden
        ref={library}
        type="file"
        accept="image/*,.heic,.heif,application/pdf,.pdf"
        onChange={pick}
      />
      {phase === 'done' ? (
        <>
          <div className={styles.success}>
            <Check size={52} aria-hidden />
          </div>
          <h1 role="status">Beleg erfolgreich hochgeladen.</h1>
          <button className={styles.secondary} onClick={reset}>
            Weiteren Beleg hochladen
          </button>
        </>
      ) : receipt ? (
        <>
          <h1>Beleg prüfen</h1>
          {selected?.preview ? (
            <Image
              src={selected.preview}
              unoptimized
              width={400}
              height={400}
              className={styles.preview}
              alt="Dein Belegfoto"
            />
          ) : (
            <div className={styles.pdf}>
              <FileText aria-hidden size={34} />
              <span>{receipt.name}</span>
            </div>
          )}
          {receipt.scan ? (
            <div className={styles.switch} role="group" aria-label="Foto zum Senden">
              <button disabled={busy} aria-pressed={!original} onClick={() => setOriginal(false)}>
                Zuschnitt
              </button>
              <button disabled={busy} aria-pressed={original} onClick={() => setOriginal(true)}>
                Original
              </button>
            </div>
          ) : (
            receipt.preview && (
              <p className={styles.notice}>Kein sicherer Zuschnitt. Du siehst das ganze Foto.</p>
            )
          )}
          <button className={styles.primary} onClick={submit} disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className={styles.spin} aria-hidden /> Wird gesendet …
              </>
            ) : (
              <>
                <Upload size={20} aria-hidden /> Beleg senden
              </>
            )}
          </button>
          <button className={styles.secondary} onClick={reset} disabled={busy}>
            Anderen Beleg wählen
          </button>
        </>
      ) : (
        <>
          <div className={styles.art}>
            <Image priority unoptimized src="/receipts/receipt.webp" width={224} height={224} alt="" />
          </div>
          <h1>Beleg hochladen</h1>
          <p>Lege den Bon flach auf eine dunkle Fläche.</p>
          <button className={styles.primary} disabled={busy} onClick={openCamera}>
            {busy ? (
              <>
                <LoaderCircle className={styles.spin} aria-hidden /> Wird vorbereitet …
              </>
            ) : (
              <>
                <Camera aria-hidden size={23} /> Beleg fotografieren
              </>
            )}
          </button>
          <button className={styles.secondary} disabled={busy} onClick={() => library.current?.click()}>
            <Images size={20} aria-hidden /> Foto oder PDF auswählen
          </button>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
