"use client";

import React, { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import {
  Button,
  Card,
  cx,
  IconButton,
  MedalBadge,
  NavList,
  OptionTile,
  OptionTileGroup,
  Segmented,
  SettingRow,
  Sheet,
  Stepper,
  Tabs,
  TextField,
  Toggle,
  Well,
  type ShapeDirection,
} from "@/components/ui";
import { Icon } from "@/components/ui/icons/Icon";
import { KeyCap } from "@/components/ui/prompts/KeyCap";
import { HeroAction, RailRow } from "@/components/menu/menu-shell";

/** One group of the kit: a plain heading and one caption */
function Group({ title, caption, children }: { title: string; caption: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex max-w-[80ch] flex-col gap-2">
        <h2 className="lc-h2">{title}</h2>
        <p className="lc-hint m-0 text-[13px]">{caption}</p>
      </div>
      {children}
    </section>
  );
}

const COLUMNS: readonly { shape: ShapeDirection; fallback?: boolean; name: string; note: string }[] = [
  { shape: "a", name: "A  Refined rounded", note: "Today's radii, finished: lit top edges, recessed wells, grooves." },
  { shape: "b", name: "B  Motorsport chamfer", note: "45° cuts: one at a surface's top end, a forward pair on actions, all four on caps and knobs." },
  { shape: "c", name: "C  Hybrid", note: "Rounded surfaces; actions cut; a tile or row cut only while chosen or under the cursor." },
  { shape: "b", fallback: true, name: "B without corner-shape", note: "What Safari and Firefox draw today: B's small radii, no cuts, the ring still whole." },
];

const SEG = [
  { id: "low", label: "Low" },
  { id: "mid", label: "Mid" },
  { id: "high", label: "High" },
] as const;

const TABS = [
  { id: "car", label: "Car" },
  { id: "tyres", label: "Tyres" },
  { id: "fuel", label: "Fuel" },
] as const;

const NAV = [
  { id: "display", label: "Display", icon: <Icon name="display" /> },
  { id: "audio", label: "Audio", icon: <Icon name="audio" />, count: 2, countLabel: "2 changed" },
  { id: "controls", label: "Controls", icon: <Icon name="controls" /> },
] as const;

/** Every part under the forced cursor, in one direction */
function Specimen({ shape, fallback }: { shape: ShapeDirection; fallback?: boolean }) {
  const [seg, setSeg] = useState<(typeof SEG)[number]["id"]>("mid");
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("car");
  const [nav, setNav] = useState<(typeof NAV)[number]["id"]>("display");
  const [tile, setTile] = useState("race");
  const [on, setOn] = useState(true);
  const [laps, setLaps] = useState(12);
  const [name, setName] = useState("Alex Rivera");
  return (
    <div data-shape={shape} data-corner={fallback ? "fallback" : undefined} className="min-w-0">
      <Sheet className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="primary" forceCursor>
            Drive
          </Button>
          <Button forceCursor>Garage</Button>
          <Button>Rest</Button>
          <IconButton aria-label="Settings" icon={<Icon name="settings" />} forceCursor />
        </div>
        <Segmented aria-label="Detail" options={SEG} value={seg} onChange={setSeg} forceCursorOn="high" fill />
        <Tabs aria-label="Setup" tabs={TABS} value={tab} onChange={setTab} forceCursorOn="tyres" size="sm" fill />
        <Card title="Setting rows" bodyClassName="gap-1">
          <SettingRow label="Mirrors" forceCursor changed>
            <Toggle checked={on} onChange={setOn} />
          </SettingRow>
          <SettingRow label="Laps">
            <Stepper value={laps} onChange={setLaps} min={1} max={50} forceCursor />
          </SettingRow>
        </Card>
        <NavList aria-label="Categories" items={NAV} value={nav} onChange={setNav} forceCursorOn="audio" navZone={`gallery-${shape}`} />
        <OptionTileGroup columns={2} aria-label="Session">
          <OptionTile checked={tile === "race"} onSelect={() => setTile("race")} title="Race" description="A grid and a finish" />
          <OptionTile checked={tile === "practice"} onSelect={() => setTile("practice")} title="Practice" description="Lap alone" forceCursor />
        </OptionTileGroup>
        <TextField label="Driver name" value={name} onChange={setName} forceCursor />
        <div className="flex flex-col gap-1">
          <HeroAction id={`gallery-drive-${shape}`} label="Drive" detail="Spa, GT3, dusk" size="slim" onClick={() => undefined} forceCursor />
          <RailRow id={`gallery-race-${shape}`} label="Race AI" icon="race" forceCursor />
          <RailRow id={`gallery-mp-${shape}`} label="Multiplayer" icon="multiplayer" chosen />
          <div className="flex flex-wrap gap-1">
            <RailRow id={`gallery-credits-${shape}`} label="Credits" icon="credits" size="sm" forceCursor />
            <RailRow id={`gallery-press-${shape}`} label="Press" icon="press" size="sm" />
          </div>
        </div>
        <Well className="flex flex-wrap items-center gap-2 p-3">
          <Badge tone="player" variant="solid">
            You
          </Badge>
          <Badge tone="best">Best</Badge>
          <Badge tone="warn" variant="outline">
            Wet
          </Badge>
          <KeyCap>Esc</KeyCap>
          <KeyCap arrow="left" />
          <MedalBadge place={1} size="sm" />
          <MedalBadge place={2} size="sm" />
          <MedalBadge place={3} size="sm" />
        </Well>
      </Sheet>
    </div>
  );
}

/** The three shape directions side by side, every part under the cursor, so the ring can be checked in each */
export function ShapesSection() {
  return (
    <div className="flex flex-col gap-14">
      <Group
        title="Shapes and the cursor"
        caption={
          <>
            Three shape directions for the same parts, each column fixed to one whatever the switch above says. Every
            part here wears the forced cursor: the volt fill, edge and halo must stay whole and follow the cut. The cuts
            are drawn with corner-shape, which shapes the border, fill, hairlines, outline and halo together, so nothing
            is clipped; a browser without it keeps the direction&apos;s radii (last column). The switch above sets the
            whole page and the game for this session.
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((c) => (
            <div key={c.name} className="flex min-w-0 flex-col gap-2.5">
              <div className="flex flex-col gap-0.5">
                <span className="lc-row-label">{c.name}</span>
                <span className="lc-hint">{c.note}</span>
              </div>
              <Specimen shape={c.shape} fallback={c.fallback} />
            </div>
          ))}
        </div>
      </Group>
      <Group
        title="Right to left"
        caption="The cuts are logical corners, so they mirror with the page: the lean of an action, the cut of a surface, the chosen marker and the bar on the current category all turn round. Here B and C in Arabic order."
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(["b", "c"] as const).map((s) => (
            <div key={s} dir="rtl" className={cx("min-w-0")}>
              <Specimen shape={s} />
            </div>
          ))}
        </div>
      </Group>
    </div>
  );
}
