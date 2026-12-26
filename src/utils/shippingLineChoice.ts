import {getApplicationState, getShipping, IShipping, IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {CUSTOM_QUOTE_SHIPPING_CODE, PICKUP_SHIPPING_CODE} from 'src/constants/shippingLineCodes';

const FIRST_LINE_INDEX = 0;

const normalizeCode = (code: string | null | undefined): string => (code ?? '').trim().toUpperCase();

export const isPickupLine = (line: IShippingLine | null | undefined): boolean => normalizeCode(line?.code) === PICKUP_SHIPPING_CODE;

export const isCustomQuoteLine = (line: IShippingLine | null | undefined): boolean => normalizeCode(line?.code) === CUSTOM_QUOTE_SHIPPING_CODE;

/** Same line: same id and same code. */
export function isSameShippingLine(a: IShippingLine | null | undefined, b: IShippingLine | null | undefined): boolean {
    return !!a && !!b && typeof a.id === 'string' && a.id !== '' && a.id === b.id && normalizeCode(a.code) === normalizeCode(b.code);
}

/**
 * Same amount: Bold sends amounts as whole cents. A numeric string ('25', '25.00') is read as its number first, so the same
 * amount in another format is still the same; an amount that is not a number is never the same as anything.
 */
export function isSameShippingAmount(a: unknown, b: unknown): boolean {
    const first = Number(a);
    const second = Number(b);
    return a !== null && a !== undefined && b !== null && b !== undefined && a !== '' && b !== '' && Number.isFinite(first) && first === second;
}

/**
 * The order checkout shows and picks from: the lines as received, except that a line with the pickup code goes last.
 * Every other line keeps its place.
 */
export function orderShippingLines(lines: Array<IShippingLine>): Array<IShippingLine>;
export function orderShippingLines(lines: Array<IShippingLine> | null | undefined): Array<IShippingLine> | null | undefined;
export function orderShippingLines(lines: Array<IShippingLine> | null | undefined): Array<IShippingLine> | null | undefined {
    if (!Array.isArray(lines)) {
        return lines;
    }
    return [...lines.filter(line => !isPickupLine(line)), ...lines.filter(isPickupLine)];
}

/** What the library holds for shipping, with the lines in checkout's order. Every read of the library's lines goes through here. */
export function getOrderedShipping(): IShipping {
    const shipping = getShipping();
    return {...shipping, available_shipping_lines: orderShippingLines(shipping?.available_shipping_lines) as Array<IShippingLine>};
}

/** The offered lines of the library's application state, in checkout's order. */
export function getOrderedAppStateShippingLines(): Array<IShippingLine> {
    return orderShippingLines(getApplicationState().shipping.available_shipping_lines) ?? [];
}

// The code of the line the shopper last clicked in the shipping lines list. Only a click sets it, never an automatic pick.
let rememberedShippingCode = '';

export function rememberShippingChoice(line: IShippingLine | null | undefined): void {
    const code = normalizeCode(line?.code);
    if (code !== '') {
        rememberedShippingCode = code;
    }
}

export function getRememberedShippingCode(): string {
    return rememberedShippingCode;
}

export function forgetShippingChoice(): void {
    rememberedShippingCode = '';
    shippingCodeShownToSheet = '';
}

// The code of the line checkout last told a wallet sheet was selected. Wallets send the option they show along with an address
// change as well as when the shopper taps another one, so only an option that differs from this one is a tap.
let shippingCodeShownToSheet = '';

export function setShippingShownToSheet(line: IShippingLine | null | undefined): void {
    shippingCodeShownToSheet = normalizeCode(line?.code);
}

/** A wallet update carried this shipping option: remember it only when it is not the option the sheet already shows. */
export function rememberWalletShippingTap(option: IShippingLine | null | undefined): void {
    if (shippingCodeShownToSheet !== '' && normalizeCode(option?.code) !== shippingCodeShownToSheet) {
        rememberShippingChoice(option);
    }
}

/**
 * The line the order should have selected, given Bold's selected line and the offered lines (in checkout's order):
 * 1. the line the shopper chose, when it is offered;
 * 2. else Bold's selected line, when it is offered and is not pickup or the custom quote (the shopper did not choose those);
 * 3. else the first offered line.
 * Resolves undefined when nothing is offered.
 */
export function pickShippingLine(selected: IShippingLine | null | undefined, offered: Array<IShippingLine> | null | undefined): IShippingLine | undefined {
    const lines = offered ?? [];
    if (lines.length === 0) {
        return undefined;
    }
    if (rememberedShippingCode !== '') {
        const remembered = lines.find(line => normalizeCode(line.code) === rememberedShippingCode);
        if (remembered) {
            return remembered;
        }
    }
    const current = lines.find(line => isSameShippingLine(line, selected));
    if (current && !isPickupLine(current) && !isCustomQuoteLine(current)) {
        return current;
    }
    return lines[FIRST_LINE_INDEX];
}
