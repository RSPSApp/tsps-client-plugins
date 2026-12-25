// RuneLite's UI swaps: an item in the bank (or any interface but the inventory and worn equipment)
// has its own left-click and shift-click, saved per component and item (tsps #10376).
import assert from "node:assert/strict";
import { test } from "node:test";

import { ClientState } from "../game/ClientState";
import { SWAP_LEFT_CLICK, SWAP_SHIFT_CLICK } from "../game/plugins/menuswapper/menuSwaps";
import { swapMessage } from "../game/plugins/menuswapper/MenuSwapperPlugin";
import type { MenuSwapperPluginConfig } from "../game/plugins/menuswapper/types";
import { applyUiSwaps, uiSwapKey } from "../game/plugins/menuswapper/uiSwaps";
import { createPrimaryWidgetActionResolver } from "../game/widgets/input/widgetPrimaryAction";
import type { SimpleMenuEntry } from "../ui/menu/MenuEngine";
import { widgetEntriesToSimple } from "../ui/menu/MenuBridge";
import { setMenuTransform } from "../ui/menu/menuTransforms";
import { deriveMenuEntriesForWidget } from "../widgets/menu/utils";

const BANK_ITEMS = (12 << 16) | 12;
const WHIP = 4151;
const KEY = `ui:${BANK_ITEMS}_${WHIP}`;
const whip = {
    uid: BANK_ITEMS, parentUid: BANK_ITEMS, fileId: -1, childIndex: 3, itemId: WHIP, name: "<col=ff9040>Abyssal whip</col>",
    actions: ["Withdraw-1", "Withdraw-5", "Withdraw-10", null, "Withdraw-X", "Withdraw-All", null, null, null, "Examine"],
};
ClientState.clearItemSelection();
ClientState.isSpellSelected = false;

type Saved = [kind: string, key: string, option: string | null, name: string, op?: number];
function run<T>(shift: boolean, config: Partial<MenuSwapperPluginConfig>, body: () => T): { result: T; saved: Saved[] } {
    const saved: Saved[] = [];
    const full = { enabled: true, swaps: {}, shiftSwaps: {}, ...config };
    setMenuTransform((entries, context) =>
        context.surface !== "widget" ? entries
            : applyUiSwaps(entries, { ...context, isShiftHeld: shift, componentId: context.widgetId }, full, (...args) => void saved.push(args as Saved)));
    try {
        return { result: body(), saved };
    } finally {
        setMenuTransform(undefined);
    }
}
/** The opened menu, by the client's own path: derived for the widget, then mapped for the menu. */
const open = (widget: any = whip) =>
    widgetEntriesToSimple(deriveMenuEntriesForWidget(widget, false, () => ~1) as any, { ui: {}, chosenWidget: widget } as any);
const options = (entries: SimpleMenuEntry[]) => entries.map((e) => e.option);
const all = { option: "Withdraw-All", name: "Abyssal whip", op: 6 };
const ten = { option: "Withdraw-10", name: "Abyssal whip", op: 3 };

test("a saved swap trades places with the top entry, once, and is a normal left click", () => {
    const { result } = run(false, { swaps: { [KEY]: all } }, open);
    assert.deepEqual(options(result),
        ["Withdraw-All", "Withdraw-5", "Withdraw-10", "Withdraw-X", "Withdraw-1", "Examine", "Cancel"]);
    assert.equal(result[0].opcode, 57, "not the low-priority op, whose click opens the menu");
});

test("Shift held uses only the shift-click swap", () => {
    const config = { swaps: { [KEY]: all }, shiftSwaps: { [KEY]: ten } };
    assert.equal(run(false, config, open).result[0].option, "Withdraw-All");
    assert.equal(run(true, config, open).result[0].option, "Withdraw-10");
    assert.equal(run(true, { swaps: { [KEY]: all } }, open).result[0].option, "Withdraw-1");
});

test("the submenus are above Examine, only with Shift held", () => {
    assert.deepEqual(options(run(false, {}, open).result),
        ["Withdraw-1", "Withdraw-5", "Withdraw-10", "Withdraw-X", "Withdraw-All", "Examine", "Cancel"]);
    const { result, saved } = run(true, {}, open);
    assert.deepEqual(options(result),
        ["Withdraw-1", "Withdraw-5", "Withdraw-10", "Withdraw-X", "Withdraw-All", SWAP_LEFT_CLICK, SWAP_SHIFT_CLICK, "Examine", "Cancel"]);
    const left = result.find((e) => e.option === SWAP_LEFT_CLICK)!;
    assert.deepEqual(options(left.subEntries!), ["Withdraw-5", "Withdraw-10", "Withdraw-X", "Withdraw-All"],
        "every op but the default one and Examine, which is never a left click here");
    left.subEntries![3].onClick!();
    assert.deepEqual(saved, [["left", KEY, "Withdraw-All", "Abyssal whip", 6]]);
});

test("a saved swap is not offered again, and Reset clears it", () => {
    const { result, saved } = run(true, { shiftSwaps: { [KEY]: ten } }, open);
    const shift = result.find((e) => e.option === SWAP_SHIFT_CLICK)!;
    assert.deepEqual(options(shift.subEntries!), ["Withdraw-5", "Withdraw-X", "Withdraw-All", "Reset"]);
    shift.subEntries!.at(-1)!.onClick!();
    assert.deepEqual(saved, [["shift", KEY, null, "Abyssal whip"]]);
});

test("the bank's items and its inventory side are swapped apart, and an item's variations together", () => {
    const side = (15 << 16) | 3;
    assert.notEqual(uiSwapKey(BANK_ITEMS, 3, WHIP), uiSwapKey(side, 3, WHIP));
    assert.equal(uiSwapKey(BANK_ITEMS, 0, 1712), uiSwapKey(BANK_ITEMS, 9, 1706), "amulet of glory (4) and (1)");
    assert.equal(uiSwapKey((149 << 16), 3, WHIP), undefined, "the inventory has its own swaps");
    assert.equal(uiSwapKey((387 << 16) | 18, 1, WHIP), undefined, "so has worn equipment");
});

test("an item with one op, and entries another plugin added, are left alone", () => {
    const single = { ...whip, actions: [null, null, null, null, null, null, null, null, null, "Examine"] };
    assert.deepEqual(options(run(true, {}, () => open(single)).result), ["Examine", "Cancel"]);
    const { result } = run(true, {}, () => {
        const context = { surface: "widget", menu: true, widgetId: BANK_ITEMS, childIndex: 3, itemId: WHIP, isShiftHeld: true, componentId: BANK_ITEMS } as const;
        return applyUiSwaps([{ option: "Withdraw-1", opIndex: 1 }, { option: "Withdraw-5", opIndex: 2 }, { option: "Edit-tags" }, { option: "Cancel" }],
            context, { enabled: true, swaps: {}, shiftSwaps: {} }, () => {});
    });
    const left = result.find((e) => e.option === SWAP_LEFT_CLICK)!;
    assert.deepEqual(options(left.subEntries!), ["Withdraw-5"]);
});

test("RuneLite's chat lines", () => {
    assert.equal(swapMessage("left", KEY, "Withdraw-All", "Abyssal whip"),
        "The default left click option for 'Abyssal whip' has been set to 'Withdraw-All'.");
    assert.equal(swapMessage("shift", KEY, null, "Abyssal whip"),
        "The default shift-click option for 'Abyssal whip' has been reset.");
});

test("every option offered becomes the left click it names", () => {
    const manager: any = { getWidgetFlags: () => ~1, getWidgetOpMask: () => 0, getWidgetByUid: () => undefined };
    const primary = createPrimaryWidgetActionResolver(
        { getSpellSelection: () => ({ getWidgetTargetMask: () => 0 }), getLeftClickOpensMenu: () => false } as any,
        {} as any, manager, {} as any);
    const { result, saved } = run(true, {}, open);
    const offered = result.find((e) => e.option === SWAP_LEFT_CLICK)!.subEntries!;
    offered.forEach((e) => e.onClick!());
    offered.forEach((e, i) => {
        const [, key, option, name, op] = saved[i];
        // The opened menu's top row; the client's own left click needs the client that sends it here.
        const swapped = run(false, { swaps: { [key]: { option: option!, name, op } } }, () => [open()[0].option, primary(whip).option]).result;
        assert.equal(swapped[0], e.option);
        assert.ok([e.option, "Withdraw-1"].includes(swapped[1]), swapped[1]);
    });
});
