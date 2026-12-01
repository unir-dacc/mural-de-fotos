"use client";

import { useState } from "react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  effectiveGraphics, presets, sliders, type Graphics, type Preferences, type Preset, type Season,
} from "@/lib/christmas/preferences";
import { useSeason } from "./seasonal-provider";

export function SeasonalControls({ mobile, onOpenCinema }: { mobile?: boolean; onOpenCinema?: () => void }) {
  const { active, openCinema } = useSeason();
  return (
    <div className={mobile ? "flex flex-wrap items-center gap-2" : "flex items-center gap-1"}>
      {active && (
        <Button variant="ghost" size="sm" type="button" onClick={() => {
          openCinema();
          onOpenCinema?.();
        }}>
          <Sparkles className="size-4" aria-hidden="true" />
          <span>Cinema</span>
        </Button>
      )}
      <SeasonalSettings compact={!mobile} />
    </div>
  );
}

export function SettingsForm({ onDone, cinema = false }: { onDone: () => void; cinema?: boolean }) {
  const { preferences, update } = useSeason();
  const [draft, setDraft] = useState<Preferences>(preferences);
  const compact = typeof window !== "undefined" && matchMedia("(max-width: 900px), (pointer: coarse)").matches;
  const selected = effectiveGraphics(draft, compact);
  const change = (patch: Partial<Preferences>) => setDraft((current) => ({ ...current, ...patch }));
  const override = (key: keyof Graphics, value: number) => change({ overrides: { ...draft.overrides, [key]: value } });

  return (
    <form className="grid gap-4" onSubmit={(event) => {
      event.preventDefault();
      update(draft);
      onDone();
    }}>
      <div className="grid grid-cols-2 gap-3">
        {!cinema && <label className="grid gap-1.5 text-sm font-medium">
          Tema sazonal
          <select className="rounded-md border bg-background p-2 text-foreground" value={draft.season} onChange={(event) => change({ season: event.target.value as Season })}>
            <option value="auto">Automático em dezembro</option>
            <option value="on">Natal ativado</option>
            <option value="off">Natal desativado</option>
          </select>
        </label>}
        <label className="grid gap-1.5 text-sm font-medium">
          Qualidade gráfica
          <select className="rounded-md border bg-background p-2 text-foreground" value={draft.preset} onChange={(event) => change({ preset: event.target.value as Preset, overrides: {} })}>
            {presets.map((preset) => <option key={preset}>{preset}</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" checked={draft.animate} onChange={(event) => change({ animate: event.target.checked })} />
        Animar a cena
      </label>
      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" checked={draft.monitor} onChange={(event) => change({ monitor: event.target.checked })} />
        Exibir métricas gráficas
      </label>
      <details>
        <summary className="cursor-pointer text-sm font-medium">Ajustes gráficos individuais</summary>
        <div className="mt-3 grid gap-x-5 gap-y-2.5 sm:grid-cols-2">
          {sliders.map(({ key, label, min, max, step }) => (
            <label className="grid text-sm" key={key}>
              <span className="flex justify-between gap-2">{label} <output>{selected[key]}</output></span>
              <input className="w-full accent-[#aa8551]" type="range" min={min} max={max} step={step} value={selected[key]} onChange={(event) => override(key, event.target.valueAsNumber)} />
            </label>
          ))}
        </div>
      </details>
      <div className="flex justify-end gap-2">
        {Object.keys(draft.overrides).length > 0 &&
          <Button type="button" variant="outline" onClick={() => change({ overrides: {} })}>Restaurar preset</Button>}
        <Button type="submit">Aplicar</Button>
      </div>
    </form>
  );
}

function SeasonalSettings({ compact }: { compact: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size={compact ? "icon" : "sm"} aria-label="Preferências da temporada" title="Preferências da temporada">
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          {!compact && <span>Preferências da temporada</span>}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto rounded-lg">
        <DialogTitle>Preferências da temporada</DialogTitle>
        <DialogDescription>O tema automático segue o horário de Porto Velho.</DialogDescription>
        {open && <SettingsForm onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
