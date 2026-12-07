import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { StatusHeader } from "./StatusHeader";
import { NoticeBar } from "./NoticeBar";
import { CindraluxBackground } from "./CindraluxBackground";
import { NightOverlay } from "./NightOverlay";
import { TimerOverlay } from "./TimerOverlay";
import { inWindow, useNightMode } from "@/hooks/useNightMode";
import { useIdle } from "@/hooks/useIdle";
import { IdleScreen } from "./idle/IdleScreen";
import { useDashboardConfig } from "@/lib/store";
import { unlockAudio } from "@/lib/chime";
import { TouchKeyboard } from "./TouchKeyboard";
import { useOnScreenKeyboard } from "@/hooks/useOnScreenKeyboard";

// Einmal beim ersten Öffnen laden; danach bleibt der gewählte Reiter erhalten.
const SettingsPanel = lazy(() => import("./SettingsPanel").then((module) => ({
  default: module.SettingsPanel,
})));

/**
 * Rahmen der Anwendung: Hintergrundebene, Statusleiste, Inhalt und das
 * Einstellungs-Overlay. Der Rahmen selbst scrollt nie — im Kiosk-Modus muss
 * das Bild stehen.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const openSettings = useCallback(() => {
    setSettingsLoaded(true);
    setSettingsOpen(true);
  }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const config = useDashboardConfig();
  // Ruhemodus optional nur im eingestellten Zeitfenster (z.B. 22–4 Uhr);
  // tagsueber bleibt dann das Dashboard stehen.
  const [idleWindowOpen, setIdleWindowOpen] = useState(true);
  useEffect(() => {
    const cfg = config?.idle;
    const check = () =>
      setIdleWindowOpen(
        !cfg?.scheduleEnabled ||
          inWindow(new Date().getHours(), cfg.startHour, cfg.endHour),
      );
    check();
    const timer = window.setInterval(check, 30_000);
    return () => window.clearInterval(timer);
  }, [config?.idle]);

  const { idle, wake } = useIdle(
    (config?.idle.enabled ?? false) && idleWindowOpen,
    config?.idle.afterSeconds ?? 120,
  );
  const openTemperature = useCallback((actionId: string) => {
    wake();
    window.dispatchEvent(
      new CustomEvent("cindralux:open-smarthome", { detail: { actionId } }),
    );
  }, [wake]);
  const tastatur = useOnScreenKeyboard(config?.appearance.onScreenKeyboard);
  const night = useNightMode(
    config?.appearance.night,
    config?.appearance.burnInProtection ?? false,
  );

  /*
   * Nachts verdrängt die Nachtansicht den Ruhebildschirm.
   *
   * Beide wollen dieselbe Fläche, und der Ruhebildschirm liegt höher — ohne
   * das hier liefe die Diashow weiter über der Nachtuhr, mit einem
   * Bildwechsel alle paar Sekunden. Genau das soll nachts aufhören: ein
   * wechselndes Vollbild leuchtet ins dunkle Zimmer und hält das Panel wach.
   * Bei reiner Abdunklung ohne Stromsparen bleibt die Diashow erlaubt — dann
   * hat sich jemand bewusst dafür entschieden.
   */
  const nightTakesOver = night.clockOnly || (night.dimmed && night.powerSave);

  // Browser erlauben Ton erst nach einer Nutzerinteraktion. Auf einem
  // Touch-Panel wird ohnehin getippt — die erste Berührung schaltet ihn frei,
  // damit ein Timer später auch ohne Geste klingeln darf.
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, {
      once: true,
      passive: true,
    });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  /*
   * Langes Tippen öffnet auf einem Touchscreen das Kontextmenü des Browsers.
   * Im Kiosk-Modus liegt es dann über dem Dashboard und lässt sich ohne Maus
   * nur schwer wieder schließen. In Eingabefeldern bleibt es erlaubt — dort
   * ist Einfügen die einzige bequeme Art, eine lange Adresse einzutragen.
   */
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      event.preventDefault();
    };

    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return (
    <div
      className="relative flex h-full flex-col gap-2.5 overflow-hidden p-2.5"
      // Einbrennschutz: sehr langsamer Versatz um wenige Pixel.
      style={{
        transform: `translate(${night.shift.x}px, ${night.shift.y}px)`,
        transition: "transform 4s linear",
        // Platz für die Bildschirmtastatur freihalten, statt sie darüberzulegen.
        paddingBottom: "calc(0.625rem + var(--osk-height))",
      }}
    >
      <CindraluxBackground />
      <StatusHeader onOpenSettings={openSettings} />
      <NoticeBar />
      <main className="relative z-10 flex min-h-0 flex-1 flex-col gap-2.5">
        {children}
      </main>

      {idle && !nightTakesOver && (
        <IdleScreen
          onWake={wake}
          onOpenTemperature={openTemperature}
          shift={night.shift}
        />
      )}
      <NightOverlay night={night} />
      <TimerOverlay />
      <TouchKeyboard aktiv={tastatur} />
      {settingsLoaded && (
        <Suspense fallback={
          <div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/95 text-zinc-300">
            Einstellungen werden geladen …
          </div>
        }>
          <SettingsPanel open={settingsOpen} onClose={closeSettings} />
        </Suspense>
      )}
    </div>
  );
}
