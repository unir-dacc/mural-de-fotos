"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Gift, SlidersHorizontal, X } from "lucide-react";
import { fetchHangingPhotos } from "@/lib/christmas/gallery";
import { useSeason } from "./seasonal-provider";
import { SettingsForm } from "./settings";
import type { HangingPhoto } from "./graphics-engine";

const GraphicsCanvas = dynamic(() => import("./graphics-canvas"), { ssr: false });

export default function CinematicExperience() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const { closeCinema, preferences, graphics, motion } = useSeason();
  const [photos, setPhotos] = useState<HangingPhoto[]>([]);
  const [message, setMessage] = useState(false);
  const [gift, setGift] = useState(-1);
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    opener.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    closeButton.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
      if (opener.current instanceof HTMLElement && opener.current.isConnected && opener.current !== document.body) {
        opener.current.focus();
      } else {
        document.querySelector<HTMLElement>(".mural-header button[aria-expanded]")?.focus();
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchHangingPhotos(controller.signal).then(setPhotos).catch(() => {});
    return () => controller.abort();
  }, []);

  const openPhoto = (id: string) => {
    closeCinema();
    router.push(`/?post=${encodeURIComponent(id)}`, { scroll: false });
  };

  return (
    <dialog ref={dialog} className="christmas-dialog" aria-labelledby="cinema-title" onCancel={(event) => {
      event.preventDefault();
      closeCinema();
    }}>
      <div className="christmas-stage">
        <GraphicsCanvas
          cinema dark
          graphics={graphics}
          motion={motion}
          automatic={preferences.preset === "Auto"}
          monitor={preferences.monitor}
          paused={settings}
          preset={preferences.preset}
          photos={photos}
          gift={gift}
          onGift={() => setMessage(true)}
          onPhoto={openPhoto}
        />
      </div>
      <div className="christmas-stage-ui">
        <header className="flex w-full items-start justify-between gap-3">
          <div className="christmas-cinema-title">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[.25em] text-[#edcf96]">Mural UNIR</p>
            <h1 id="cinema-title" className="christmas-display-title">Natal no Mural</h1>
          </div>
          <div className="flex gap-2">
            <button type="button" className="christmas-action" aria-label="Ajustes gráficos" aria-expanded={settings} onClick={() => setSettings(!settings)}>
              <SlidersHorizontal className="size-4" />
            </button>
            <button ref={closeButton} type="button" className="christmas-action" onClick={closeCinema}>
              <X className="size-4" aria-hidden="true" /> Sair
            </button>
          </div>
        </header>
        {settings && <section aria-label="Ajustes gráficos" className="christmas-panel absolute right-4 top-20 max-h-[72dvh] w-[min(34rem,calc(100%_-_2rem))] overflow-y-auto p-5">
          <SettingsForm cinema onDone={() => setSettings(false)} />
        </section>}
        <div className="flex max-w-[min(34rem,100%)] flex-col items-start gap-3">
          {message && <div role="status" className="christmas-panel px-4 py-3 text-sm">
            Feliz Natal à comunidade de Ciência da Computação da UNIR. Que venham novas histórias para guardar neste mural.
          </div>}
          <button type="button" className="christmas-action" onClick={() => {
            if (message) {
              setGift(-1);
              setMessage(false);
            } else {
              setGift(0);
              setMessage(true);
            }
          }}>
            <Gift className="size-4" aria-hidden="true" />
            {message ? "Fechar presente" : "Abrir presente"}
          </button>
          {photos.length > 0 && <nav aria-label="Publicações na cena" className="flex max-w-full flex-wrap gap-1.5">
            {photos.map((photo) => <Link
              key={photo.id}
              href={`/?post=${encodeURIComponent(photo.id)}`}
              scroll={false}
              onClick={closeCinema}
              className="christmas-action max-w-[12rem] text-xs"
            ><span className="truncate">{photo.title}</span></Link>)}
          </nav>}
        </div>
      </div>
    </dialog>
  );
}
