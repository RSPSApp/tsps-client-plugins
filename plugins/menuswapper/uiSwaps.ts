import { mapVariation } from "@runelite/client/game/ItemVariationMapping";
import { INVENTORY, WORNITEMS } from "../../../runelite/api/gameval/InterfaceID";
import { MenuTargetType } from "../../../rs/MenuEntry";
import { asLeftClickEntry, type SimpleMenuEntry } from "../../../ui/menu/MenuEngine";
import type { MenuTransformContext } from "../../../ui/menu/menuTransforms";
import { plainTargetName, SWAP_LEFT_CLICK, SWAP_SHIFT_CLICK, type SaveSwap } from "./menuSwaps";
import type { MenuSwapKind, MenuSwapperPluginConfig } from "./types";

/**
 * RuneLite's UI swaps: the left-click and shift-click of an item in an interface other than the
 * inventory (the bank, its inventory side, a deposit box...). They are saved apart from the
 * inventory's swaps, per component and item, by the op's number.
 */
export type UiSwapContext = Extract<MenuTransformContext, { surface: "widget" }> & {
    isShiftHeld: boolean;
    /** The item's component: for a slot in a container, the container (Widget.getId). */
    componentId: number;
};

/** RuneLite's op identifier for the item's Use; its other ops count from 1. */
const TARGET_OP = 0;
/** RuneLite lists a component's Use after its fifth op. */
const rank = (op: number) => (op === TARGET_OP ? 5.5 : op);

/** The item's own op an entry is, undefined for Cancel and entries plugins added. */
const uiOp = (entry: SimpleMenuEntry): number | undefined =>
    typeof entry.opIndex === "number" && entry.opIndex >= 0 && entry.opSubIndex === undefined ? entry.opIndex : undefined;

/**
 * The key an item's UI swaps are saved under: its component and, for a slot in a container, its
 * base variation. Undefined for the inventory and worn equipment, which RuneLite swaps on their own.
 */
export function uiSwapKey(componentId: number, childIndex: number, itemId: number): string | undefined {
    const group = componentId >>> 16;
    if (group === INVENTORY || group === WORNITEMS || itemId < 0) return undefined;
    return childIndex < 0 ? `ui:${componentId}` : `ui:${componentId}_${mapVariation(itemId)}`;
}

/** Puts the saved op on top (trading places with the top entry), and adds the "Swap ... click" submenus. */
export function applyUiSwaps(
    entries: SimpleMenuEntry[],
    context: UiSwapContext,
    config: MenuSwapperPluginConfig,
    save: SaveSwap,
): SimpleMenuEntry[] {
    if (!config.enabled) return entries;
    const key = uiSwapKey(context.componentId, context.childIndex, context.itemId);
    if (!key) return entries;
    const chosen = (context.isShiftHeld ? config.shiftSwaps : config.swaps)[key];
    const customize = context.menu && context.isShiftHeld;
    if (!chosen && !customize) return entries;
    // As RuneLite, an item with a single op has nothing to swap.
    if (entries.filter((e) => uiOp(e) !== undefined).length < 2) return entries;

    let out = entries;
    const at = chosen ? entries.findIndex((e) => uiOp(e) === chosen.op) : -1;
    if (at > 0) {
        out = entries.slice();
        out[at] = entries[0];
        // A low-priority op (Withdraw-All) becomes a normal one, or the click would open the menu.
        out[0] = asLeftClickEntry(entries[at]);
    }
    return customize ? withSubmenus(out, key, config, save) : out;
}

/** "Swap left-click" and "Swap shift-click" above Examine, as RuneLite's configureUiSwap. */
function withSubmenus(
    entries: SimpleMenuEntry[],
    key: string,
    config: MenuSwapperPluginConfig,
    save: SaveSwap,
): SimpleMenuEntry[] {
    const ops = entries.flatMap((entry) => {
        const op = uiOp(entry);
        // Ours: RuneLite also offers Examine, but this client never takes it as the left click, so
        // the click would run the option below it.
        return op === undefined || /^examine$/i.test(String(entry.option)) ? [] : [{ op, option: String(entry.option), target: String(entry.target ?? "") }];
    });
    if (ops.length < 2) return entries;
    // The item's own left-click, whatever is swapped now, is not offered: Reset brings it back.
    const lowest = ops.reduce((a, b) => (rank(b.op) < rank(a.op) ? b : a)).op;
    const target = ops[0].target;
    const name = plainTargetName(target);
    const submenu = (kind: MenuSwapKind, option: string): SimpleMenuEntry => {
        const saved = (kind === "left" ? config.swaps : config.shiftSwaps)[key];
        return {
            option,
            target,
            targetType: MenuTargetType.NONE,
            deprioritized: true,
            onClick: () => {},
            subEntries: [
                ...ops.filter(({ op }) => op !== lowest && op !== saved?.op).map(({ op, option: chosen }) =>
                    ({ option: chosen, target: "", onClick: () => save(kind, key, plainTargetName(chosen), name, op) })),
                ...(saved ? [{ option: "Reset", target: "", onClick: () => save(kind, key, null, name) }] : []),
            ],
        };
    };
    // RuneLite adds them third from the bottom: above the last entry over Cancel.
    const cancel = entries.findIndex((e) => /^cancel$/i.test(String(e.option)));
    const index = Math.max(0, (cancel < 0 ? entries.length : cancel) - 1);
    const out = entries.slice();
    out.splice(index, 0, submenu("left", SWAP_LEFT_CLICK), submenu("shift", SWAP_SHIFT_CLICK));
    return out;
}
