import { PanelExtensionContext, SettingsTreeAction, SettingsTreeNodes } from "@foxglove/extension";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useControlPanelState } from "./useControlPanelState";

import type { KeyboardMappingView } from "@/components/Keyboard/KeyboardControl";
import {
  createKeyboardMapping,
  normalizeKeyboardKey,
  readKeyboardMappingJson,
} from "@/components/Keyboard/keyboardMapping";
import {
  buildSettingsTree,
  buildSettingsTreeLite,
  settingsActionReducer,
  type KeyboardMappingDraft,
} from "@/config/panelSettings";
import { Joy } from "@/types";
import { joyToTwist } from "@/utils/twistMapping";

export type ControlPanelEffectsProps = {
  context: PanelExtensionContext;
  config: ReturnType<typeof useControlPanelState>["config"];
  setConfig: ReturnType<typeof useControlPanelState>["setConfig"];
  joy: Joy | undefined;
  setJoy: (joy: Joy | undefined) => void;
  availableControllers: Gamepad[];
  buildSettingsTreeFn?: (
    config: ReturnType<typeof useControlPanelState>["config"],
    availableControllers: Gamepad[],
    keyboardMappingDraft?: KeyboardMappingDraft,
  ) => SettingsTreeNodes;
};

const builtInKeyboard = createKeyboardMapping();

export function useControlPanelEffects({
  context,
  config,
  setConfig,
  joy,
  setJoy,
  availableControllers,
  buildSettingsTreeFn = buildSettingsTree,
}: ControlPanelEffectsProps): KeyboardMappingView {
  const isLite = buildSettingsTreeFn === buildSettingsTreeLite;
  const mappingJson = isLite ? undefined : config.keyboardMappingJson;
  const inlineMapping = useMemo(() => readKeyboardMappingJson(mappingJson), [mappingJson]);
  const selectedMapping = inlineMapping.mapping ?? builtInKeyboard;
  const [keyboard, setKeyboard] = useState(selectedMapping);
  const [mappingDraft, setMappingDraft] = useState<KeyboardMappingDraft>();
  const heldKeys = useRef(new Map<string, string>());
  const outputSize = useRef({ axes: 0, buttons: 0 });

  useEffect(() => {
    heldKeys.current.clear();
    setKeyboard(selectedMapping);
  }, [selectedMapping]);

  // Advertised topic refs — bookkeeping only, mutations don't need re-renders
  const pubTopicRef = useRef<string | undefined>(undefined);
  const pubTwistTopicRef = useRef<string | undefined>(undefined);

  const changeKeyValue = useCallback((key: string, value: number) => {
    setKeyboard((prev) => {
      const binding = prev.get(key);
      if (!binding || binding.value === value) {
        return prev;
      }

      const keys = new Map(prev);
      keys.set(key, { ...binding, value });
      return keys;
    });
  }, []);

  const releaseKeys = useCallback(() => {
    for (const key of heldKeys.current.values()) {
      changeKeyValue(key, 0);
    }
    heldKeys.current.clear();
  }, [changeKeyValue]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest("input, textarea, select") != undefined))
      ) {
        return;
      }

      const key = normalizeKeyboardKey(event.key);
      heldKeys.current.set(event.code || key, key);
      changeKeyValue(key, 1);
    },
    [changeKeyValue],
  );

  const handleKeyUp = useCallback(
    (event: KeyboardEvent) => {
      const code = event.code || normalizeKeyboardKey(event.key);
      const key = heldKeys.current.get(code);
      if (key != undefined) {
        heldKeys.current.delete(code);
        changeKeyValue(key, 0);
      }
    },
    [changeKeyValue],
  );

  // Reset Joy when input source changes
  useEffect(() => {
    setJoy(undefined);
  }, [config.dataSource, setJoy]);

  // Register the settings tree
  useEffect(() => {
    const draft =
      mappingDraft ??
      (inlineMapping.error
        ? { value: config.keyboardMappingJson ?? "", error: inlineMapping.error }
        : undefined);
    context.updatePanelSettingsEditor({
      actionHandler: (action: SettingsTreeAction) => {
        if (
          !isLite &&
          action.action === "update" &&
          action.payload.path.join(".") === "input.keyboard.keyboardMappingJson"
        ) {
          const value = typeof action.payload.value === "string" ? action.payload.value : "";
          const { error } = readKeyboardMappingJson(value);
          if (error != undefined) {
            setMappingDraft({ value, error });
            return;
          }

          setMappingDraft(undefined);
          setConfig((prev) =>
            prev.keyboardMappingJson === value ? prev : { ...prev, keyboardMappingJson: value },
          );
          return;
        }
        setConfig((prevConfig) => settingsActionReducer(prevConfig, action));
      },
      nodes: buildSettingsTreeFn(config, availableControllers, draft),
    });
  }, [
    context,
    config,
    setConfig,
    availableControllers,
    buildSettingsTreeFn,
    inlineMapping.error,
    isLite,
    mappingDraft,
  ]);

  // Keyboard event listeners
  useEffect(() => {
    if (config.dataSource === "keyboard") {
      document.addEventListener("keydown", handleKeyDown);
      document.addEventListener("keyup", handleKeyUp);
      window.addEventListener("blur", releaseKeys);
      return () => {
        document.removeEventListener("keydown", handleKeyDown);
        document.removeEventListener("keyup", handleKeyUp);
        window.removeEventListener("blur", releaseKeys);
        releaseKeys();
      };
    }
    return undefined;
  }, [config.dataSource, handleKeyDown, handleKeyUp, releaseKeys]);

  // Generate Joy from keyboard keystrokes
  useEffect(() => {
    if (config.dataSource !== "keyboard") {
      return;
    }

    const axes: number[] = [];
    const buttons: number[] = [];

    keyboard.forEach((value) => {
      if (value.button >= 0) {
        while (buttons.length <= value.button) {
          buttons.push(0);
        }
        buttons[value.button] = Math.max(buttons[value.button] ?? 0, value.value);
      } else if (value.axis >= 0) {
        while (axes.length <= value.axis) {
          axes.push(0);
        }
        if (axes[value.axis] != undefined) {
          axes[value.axis]! += (value.direction > 0 ? 1 : -1) * value.value; // NOSONAR
        }
      }
    });

    // Include explicit zeros for indices removed by a hot reload.
    const previousSize = outputSize.current;
    outputSize.current = { axes: axes.length, buttons: buttons.length };
    while (axes.length < previousSize.axes) {
      axes.push(0);
    }
    while (buttons.length < previousSize.buttons) {
      buttons.push(0);
    }

    setJoy({
      header: { frame_id: "", stamp: { sec: 0, nsec: 0 } },
      axes: axes.map((value) => Math.max(-1, Math.min(1, value))),
      buttons,
    });
  }, [config.dataSource, keyboard, setJoy]);

  // Advertise / unadvertise Joy topic
  useEffect(() => {
    if (config.publishJoy) {
      pubTopicRef.current = config.pubJoyTopic;
      context.advertise?.(config.pubJoyTopic, "sensor_msgs/msg/Joy");
    } else if (pubTopicRef.current) {
      context.unadvertise?.(pubTopicRef.current);
      pubTopicRef.current = undefined;
    }
  }, [config.pubJoyTopic, config.publishJoy, context]);

  // Advertise / unadvertise Twist topic
  useEffect(() => {
    if (config.publishTwistMode) {
      pubTwistTopicRef.current = config.pubTwistTopic;
      context.advertise?.(config.pubTwistTopic, "geometry_msgs/msg/Twist");
    } else if (pubTwistTopicRef.current) {
      context.unadvertise?.(pubTwistTopicRef.current);
      pubTwistTopicRef.current = undefined;
    }
  }, [config.pubTwistTopic, config.publishTwistMode, context]);

  // Publish Joy
  useEffect(() => {
    if (config.publishJoy && pubTopicRef.current && joy) {
      context.publish?.(pubTopicRef.current, joy);
    }
  }, [context, config.pubJoyTopic, config.publishJoy, joy]);

  // Publish Twist
  useEffect(() => {
    if (config.publishTwistMode && pubTwistTopicRef.current && joy) {
      const activeTwistMapping =
        config.dataSource === "gamepad"
          ? config.twistMappingGamepad
          : config.dataSource === "keyboard"
            ? config.twistMappingKeyboard
            : config.twistMappingJoystick;
      context.publish?.(pubTwistTopicRef.current, joyToTwist(joy, activeTwistMapping));
    }
  }, [
    context,
    config.dataSource,
    config.pubTwistTopic,
    config.publishTwistMode,
    config.twistMappingGamepad,
    config.twistMappingKeyboard,
    config.twistMappingJoystick,
    joy,
  ]);

  // Persist config
  useEffect(() => {
    if (isLite) {
      const liteConfig = { ...config };
      delete liteConfig.keyboardMappingJson;
      context.saveState(liteConfig);
      return;
    }
    context.saveState(inlineMapping.error ? { ...config, keyboardMappingJson: undefined } : config);
  }, [context, config, inlineMapping.error, isLite]);

  return {
    mapping: keyboard,
    joy: config.dataSource === "keyboard" ? joy : undefined,
  };
}
