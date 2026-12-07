import { kbmapping1 } from "@/mappings";
import { KbMap } from "@/types";

/**
 * Builds the initial keyboard state map from the raw JSON mapping.
 * Each entry tracks the current value (0 = released) for a key.
 */
export function createKeyboardMapping(raw: unknown = kbmapping1): Map<string, KbMap> {
  if (raw == undefined || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Expected a JSON object keyed by keyboard key.");
  }

  const keyMap = new Map<string, KbMap>();

  for (const [name, value] of Object.entries(raw) as [string, unknown][]) {
    const key = normalizeKeyboardKey(name);
    if ((key !== " " && !key.trim()) || keyMap.has(key)) {
      throw new Error(`Invalid or duplicate key ${JSON.stringify(name)}.`);
    }
    if (value == undefined || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(`Expected a mapping object for ${JSON.stringify(name)}.`);
    }

    const { axis, button, direction } = value as Record<string, unknown>;
    const hasAxis = axis !== -1;
    const hasButton = button !== -1;
    if (!isIndex(axis) || !isIndex(button) || hasAxis === hasButton) {
      throw new Error(
        `Set one axis or button index (0–255) for ${JSON.stringify(name)}, with -1 for the other.`,
      );
    }

    const validDirection = hasAxis
      ? direction === "+" || direction === "-"
      : direction == undefined;
    if (!validDirection) {
      throw new Error(
        `Invalid direction for ${JSON.stringify(name)}. Use "+" or "-" for axes and null for buttons.`,
      );
    }

    keyMap.set(key, {
      button,
      axis,
      direction: direction === "+" ? 1 : 0,
      value: 0,
    });
  }
  return keyMap;
}

export function normalizeKeyboardKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

export function readKeyboardMappingJson(text: string | undefined): {
  mapping?: ReadonlyMap<string, KbMap>;
  error?: string;
} {
  if (!text?.trim()) {
    return {};
  }

  try {
    const raw: unknown = JSON.parse(text);
    return { mapping: createKeyboardMapping(raw) };
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : String(cause) };
  }
}

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= -1 && value <= 255;
}
