"use client";

import React from "react";
import { Button, NotificationCard, notify, PromptPill, type NotificationItem } from "@/components/ui";
import { Icon } from "@/components/ui/icons/Icon";

/*
 * The kit's later additions, each shown where a screen would use it: the second line driving messages and prompts take,
 * the non-modal layer, Esc in a dialog's field, the slot a screen places, the jump over a screen, the display roles,
 * MediaTile's tooltip, preview and arriving picture, glass through a fade, Stagger once, the motion helpers, Arabic
 * spacing in a subtree and the progress bar's sign of life. Every demo carries a data-kit-demo name the checks use.
 */

const CARD = "rounded-lc-card border border-white/9 bg-lc-carbon/82 p-4.5";

function CardHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="lc-h3">{title}</h3>
      {children ? <p className="lc-hint">{children}</p> : null}
    </div>
  );
}

function Demo({ name, title, children, hint }: { name: string; title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div data-kit-demo={name} className={`${CARD} flex min-w-0 flex-col gap-4`}>
      <CardHead title={title}>{hint}</CardHead>
      {children}
    </div>
  );
}

/** A message as the store would hand it to a renderer, for drawing one on its own */
function item(over: Partial<NotificationItem> & Pick<NotificationItem, "id" | "title">): NotificationItem {
  return {
    key: null,
    slot: "top",
    place: "top",
    tone: "info",
    priority: "normal",
    detail: null,
    icon: null,
    progress: null,
    actions: [],
    hint: null,
    dismissible: true,
    driving: true,
    announce: null,
    status: "shown",
    count: 1,
    said: 0,
    order: 0,
    total: null,
    left: null,
    running: false,
    ...over,
  };
}

/* ---- Second lines while driving --------------------------------------------------------------------------------- */

function DrivingLines() {
  return (
    <Demo
      name="quiet-detail"
      title="Driving messages with a second line"
      hint="Quiet (driving) cards wrap a long title to two lines and show a one-line detail when there is one; a prompt shows its detail under the message. With neither, the compact height stays."
    >
      <div className="flex flex-col items-start gap-2.5 rounded-lc-tile bg-linear-120 from-lc-keyline to-lc-void p-4">
        <div data-kit-quiet="plain" className="max-w-full">
          <NotificationCard quiet item={item({ id: "q1", title: "Pit lane open" })} />
        </div>
        <div data-kit-quiet="detail" className="w-80 max-w-full">
          <NotificationCard quiet item={item({ id: "q2", tone: "caution", title: "Tyres are cold", detail: "Take it easy for a lap before you push" })} />
        </div>
        <div data-kit-quiet="long" className="w-80 max-w-full">
          <NotificationCard
            quiet
            item={item({ id: "q3", tone: "success", title: "Personal best in sector 2, and the fastest of anyone on this circuit today" })}
          />
        </div>
      </div>
      <div className="flex flex-col items-center gap-2.5">
        <div data-kit-pill="plain" className="max-w-full">
          <PromptPill icon={<Icon name="controller" size="md" />} actions={[{ label: "Pair", onPress: () => {} }]} onDismiss={() => {}}>
            Pair your DualSense for trigger feedback
          </PromptPill>
        </div>
        <div data-kit-pill="detail" className="max-w-full">
          <PromptPill
            icon={<Icon name="controller" size="md" />}
            detail="Settings, Controls: it takes a few seconds"
            actions={[{ label: "Pair", onPress: () => {} }]}
            onDismiss={() => {}}
          >
            Pair your DualSense for trigger feedback
          </PromptPill>
        </div>
        <div data-kit-pill="compact-detail" className="max-w-full">
          <PromptPill compact tone="info" detail="Box this lap for wets" hint={{ keys: "P", pad: "y", label: "Pit" }}>
            Rain in 2 minutes
          </PromptPill>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          data-kit-fire="bottom-detail"
          onClick={() =>
            notify({
              id: "kit-bottom-detail",
              slot: "bottom",
              icon: <Icon name="controller" size="md" />,
              title: "Pair your DualSense for trigger feedback",
              detail: "Settings, Controls: it takes a few seconds",
              actions: [{ label: "Pair", onPress: () => {} }],
            })
          }
        >
          A prompt with a detail, through the centre
        </Button>
        <Button
          size="sm"
          variant="ghost"
          data-kit-fire="top-detail"
          onClick={() => notify({ id: "kit-top-detail", tone: "caution", title: "Tyres are cold", detail: "Take it easy for a lap before you push" })}
        >
          A message with a detail
        </Button>
      </div>
    </Demo>
  );
}

/* ---- The section ------------------------------------------------------------------------------------------------ */

export function AdditionsSection() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="lc-h2">Additions</h2>
        <p className="lc-hint max-w-3xl">
          What the screens asked the kit for once they were built on it. Each card shows one addition as a screen would use
          it; docs/DESIGN.md names the props and classes.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <DrivingLines />
      </div>
    </div>
  );
}
