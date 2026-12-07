import type * as React from "react";

import { ControlCard } from "@/components/control-card";
import { cn } from "@/lib/utils";
import type { Joy, KbMap } from "@/types";

export type KeyboardMappingView = {
  mapping: ReadonlyMap<string, KbMap>;
  joy: Joy | undefined;
};

const KEY_LABELS = new Map([
  ["ArrowUp", "↑"],
  ["ArrowDown", "↓"],
  ["ArrowLeft", "←"],
  ["ArrowRight", "→"],
  [" ", "Space"],
]);

export interface KeyState {
  w: boolean;
  a: boolean;
  s: boolean;
  d: boolean;
  arrowUp: boolean;
  arrowLeft: boolean;
  arrowDown: boolean;
  arrowRight: boolean;
}

export interface KeyboardControlProps {
  keyboard: KeyboardMappingView;
  compact?: boolean;
  showRightSide?: boolean;
  onShowRightSideChange?: (payload: { showRightSide: boolean }) => void;
  enabled?: boolean;
  showControlButtons?: boolean;
  onEnabledChange?: (payload: { enabled: boolean }) => void;
}

export default function KeyboardControl({
  keyboard: { mapping, joy },
  compact = false,
  showRightSide = true,
  onShowRightSideChange,
  enabled = true,
  showControlButtons = true,
  onEnabledChange,
}: KeyboardControlProps): React.ReactElement {
  const axes = joy?.axes ?? [];

  const rightPaneContent = (
    <div>
      <h3 className="text-sm font-medium text-muted-foreground mb-3">Output</h3>
      <div className="grid grid-cols-2 gap-3 text-sm font-mono">
        {axes.map((value, index) => (
          <div
            key={index}
            className="flex items-center justify-between rounded-md bg-muted/30 px-3 py-2"
          >
            <span className="text-muted-foreground">Axis {index}</span>
            <span className="font-semibold text-foreground tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <ControlCard
      title="Keyboard"
      compact={compact}
      enabled={enabled}
      onEnabledChange={
        onEnabledChange
          ? ({ enabled: newEnabled }) => {
              onEnabledChange({ enabled: newEnabled });
            }
          : undefined
      }
      leftPaneReservedWidth={220}
      rightPaneMinWidth={320}
      showRightPane={showRightSide}
      onRightPaneChange={({ show }) => {
        onShowRightSideChange?.({ showRightSide: show });
      }}
      showPowerButton={showControlButtons && !!onEnabledChange}
      showRightPaneToggleButton={showControlButtons}
      rightPaneContent={rightPaneContent}
    >
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
        <div className="flex flex-wrap justify-center gap-2 overflow-auto">
          {mapping.size === 0 && <p>No keys mapped</p>}
          {Array.from(mapping, ([key, binding]) => (
            <kbd
              key={key}
              title={binding.button >= 0 ? `Button ${binding.button}` : `Axis ${binding.axis}`}
              data-pressed={binding.value !== 0}
              className={cn(
                "rounded-md border px-2 py-1 font-semibold",
                binding.value !== 0 && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {KEY_LABELS.get(key) ?? (key.length === 1 ? key.toUpperCase() : key)}
            </kbd>
          ))}
        </div>
      </div>
    </ControlCard>
  );
}
