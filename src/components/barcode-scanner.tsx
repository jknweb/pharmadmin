"use client";

import { useEffect, useRef, useState } from "react";
import { ScanLine } from "lucide-react";
import { Button, Modal } from "@/components/ui";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (options?: { formats?: string[] }) => Detector;

function getDetector(): DetectorCtor | null {
  return typeof window !== "undefined" && "BarcodeDetector" in window ? ((window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector) : null;
}

// Lecture de code-barres par la caméra (API BarcodeDetector du navigateur)
export function BarcodeScanner({ open, onClose, onDetected }: { open: boolean; onClose: () => void; onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const Ctor = getDetector();
    if (!Ctor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("Ce navigateur ne sait pas lire les codes-barres par la caméra. Utilisez Chrome sur Android, ou saisissez le code à la main (une douchette USB ou Bluetooth fonctionne aussi).");
      return;
    }
    setError(null);
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const detector = new Ctor({ formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "qr_code", "data_matrix", "itf"] });

    const scan = async () => {
      if (stopped || !videoRef.current) return;
      try {
        const codes = await detector.detect(videoRef.current);
        const value = codes[0]?.rawValue?.trim();
        if (value) {
          navigator.vibrate?.(80);
          onDetected(value);
          return;
        }
      } catch {
        // Image pas encore prête
      }
      timer = setTimeout(scan, 250);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        stream = s;
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = s;
        await videoRef.current.play();
        void scan();
      })
      .catch(() => setError("Accès à la caméra refusé ou indisponible. Autorisez la caméra dans le navigateur, ou saisissez le code."));

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, onDetected]);

  return (
    <Modal open={open} onClose={onClose} title="Scanner un code-barres" footer={<Button variant="secondary" onClick={onClose}>Fermer</Button>}>
      {error ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}</p>
      ) : (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" />
        </div>
      )}
      <p className="mt-3 text-center text-xs text-muted">Placez le code-barres dans le cadre, bien éclairé.</p>
    </Modal>
  );
}

export function ScanButton({ onClick, label = "Scanner" }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="secondary" onClick={onClick} aria-label={label} className="shrink-0 px-3">
      <ScanLine aria-hidden className="size-5" />
    </Button>
  );
}
