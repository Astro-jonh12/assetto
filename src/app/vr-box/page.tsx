"use client";

import { useEffect, useRef, useState } from "react";
import { Euler, MathUtils, Quaternion } from "three";
import { loadPlayerSettings } from "@/lib/settings/player-settings";
import { VrBoxSession } from "@/lib/vr-box/vr-box-state";
import { VrBoxTracker } from "@/lib/vr-box/vr-box-tracker";

const messages: Record<string, string> = {
  "insecure-context": "Abra a página por HTTPS.",
  "orientation-unavailable": "Este navegador não oferece orientação do dispositivo.",
  "permission-denied": "Permissão negada. Libere os sensores nas configurações do navegador.",
  "sensor-unavailable": "Sem leitura completa dos três eixos. Mova o telefone e tente novamente.",
  "tracking-lost": "Leituras interrompidas. Mova o telefone e reinicie o teste.",
  requesting: "Aguardando sua permissão…",
  "waiting-sensor": "Aguardando os três eixos…",
  suspended: "Teste pausado. Toque em iniciar para recalibrar.",
  active: "Rastreamento ativo",
  off: "Segure o celular na horizontal e olhe para frente.",
};

export default function VrBoxDiagnostics() {
  const tracker = useRef<VrBoxTracker | null>(null);
  const [status, setStatus] = useState("off");
  const [values, setValues] = useState<string[]>([]);
  useEffect(() => {
    // This standalone page has no drive session, steering input or XR renderer.
    const session = new VrBoxSession(() => false, false);
    const sensor = tracker.current = new VrBoxTracker(session, loadPlayerSettings().vrBox.tracking);
    const q = new Quaternion();
    const e = new Euler();
    const timer = window.setInterval(() => {
      const support = session.availability();
      const available = support === "permission-required" || support === "probe-required";
      const valid = sensor.read(q);
      setStatus(available ? session.failure ?? session.state : support);
      if (!valid) {
        setValues(old => old.length ? [] : old);
        return;
      }
      e.setFromQuaternion(q, "YXZ");
      setValues([...[e.y, e.x, e.z].map(a => MathUtils.radToDeg(a).toFixed(1) + "°"),
        Math.round(sensor.sampleHz) + " Hz", Math.round(sensor.ageMs ?? 0) + " ms", sensor.screenAngle + "°"]);
    }, 100);
    return () => {
      clearInterval(timer);
      sensor.stop();
      session.dispose();
      tracker.current = null;
    };
  }, []);
  const running = ["requesting", "waiting-sensor", "active"].includes(status);
  const blocked = ["insecure-context", "orientation-unavailable"].includes(status);
  return (
    <main lang="pt-BR" className="fixed inset-0 overflow-y-auto bg-lc-void p-5 text-white">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-bold uppercase">VR Box · Sensores 3DoF</h1>
          <a href="/play" className="text-lc-volt underline">Voltar ao jogo</a>
        </div>
        <p role="status">{messages[status] ?? status}</p>
        <dl className="grid grid-cols-3 gap-2">
          {["Giro lateral", "Olhar vertical", "Inclinação", "Frequência", "Última leitura", "Tela"].map((label, i) => (
            <div key={label} className="rounded-lc-card border border-lc-line p-3">
              <dt className="lc-hint">{label}</dt>
              <dd className="font-bold tabular-nums text-lc-volt">{values[i] ?? "—"}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-3">
          <button className="rounded-lc-tile bg-lc-volt px-5 py-3 font-bold text-lc-void disabled:opacity-40"
            disabled={blocked} onClick={() => running ? tracker.current?.stop() : void tracker.current?.start()}>
            {running ? "Parar" : "Iniciar teste"}
          </button>
          <button className="rounded-lc-tile border border-lc-line px-5 py-3 disabled:opacity-40"
            disabled={!values.length} onClick={() => tracker.current?.recenter()}>Centralizar</button>
        </div>
        <p className="lc-hint">A primeira leitura define o centro. Mova a cabeça devagar. As leituras ficam apenas na memória desta página.</p>
      </div>
    </main>
  );
}
