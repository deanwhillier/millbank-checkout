import {IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {
    forgetShippingChoice,
    getRememberedShippingCode,
    isSameShippingAmount,
    isSameShippingLine,
    orderShippingLines,
    pickShippingLine,
    rememberShippingChoice,
    rememberWalletShippingTap,
    setShippingShownToSheet,
} from 'src/utils/shippingLineChoice';
import {CUSTOM_QUOTE_SHIPPING_CODE, PICKUP_SHIPPING_CODE} from 'src/constants';

const pickup: IShippingLine = {id: '1', description: 'Pickup – Free', amount: 0, code: PICKUP_SHIPPING_CODE};
const customQuote: IShippingLine = {id: '2', description: 'Request a custom shipping quote', amount: 0, code: CUSTOM_QUOTE_SHIPPING_CODE};
const courier: IShippingLine = {id: '3', description: 'Courier', amount: 25, code: 'COURIER-FLAT-FEE'};
const express: IShippingLine = {id: '4', description: 'Express', amount: 40, code: 'COURIER-QUOTE|7|EXP'};

describe('orderShippingLines', () => {
    test('moves the pickup line last and keeps every other line where it was', () => {
        expect(orderShippingLines([pickup, courier, express])).toEqual([courier, express, pickup]);
        expect(orderShippingLines([express, pickup, courier])).toEqual([express, courier, pickup]);
    });

    test('with two $0 lines the custom quote comes before pickup, whatever order Bold sent', () => {
        expect(orderShippingLines([pickup, customQuote])).toEqual([customQuote, pickup]);
        expect(orderShippingLines([customQuote, pickup])).toEqual([customQuote, pickup]);
    });

    test('matches the pickup code ignoring case and spaces, and leaves a list without pickup alone', () => {
        const odd = {...pickup, code: ' pickup '};
        expect(orderShippingLines([odd, courier])).toEqual([courier, odd]);
        expect(orderShippingLines([courier, express])).toEqual([courier, express]);
    });

    test('does not change the list it was given, and passes through a missing list', () => {
        const lines = [pickup, courier];
        orderShippingLines(lines);
        expect(lines).toEqual([pickup, courier]);
        expect(orderShippingLines(undefined)).toBeUndefined();
    });
});

describe('isSameShippingLine', () => {
    test('needs the same id and the same code', () => {
        expect(isSameShippingLine(courier, {...courier})).toBe(true);
        expect(isSameShippingLine(courier, {...courier, code: PICKUP_SHIPPING_CODE})).toBe(false);
        expect(isSameShippingLine(courier, {...express, id: courier.id})).toBe(false);
        expect(isSameShippingLine(courier, undefined)).toBe(false);
        expect(isSameShippingLine({...courier, id: ''}, {...courier, id: ''})).toBe(false);
    });
});

describe('pickShippingLine', () => {
    beforeEach(() => {
        forgetShippingChoice();
    });

    test('keeps Bold\'s selected line when it is offered and is a delivery line', () => {
        expect(pickShippingLine(express, [courier, express, pickup])).toBe(express);
    });

    test('with no selection or a line that is no longer offered it takes the first line', () => {
        expect(pickShippingLine(undefined, [courier, express, pickup])).toBe(courier);
        expect(pickShippingLine({...express, id: 'gone'}, [courier, pickup])).toBe(courier);
    });

    test('a pickup or custom quote line the shopper did not choose is replaced by the first line', () => {
        expect(pickShippingLine(pickup, [courier, pickup])).toBe(courier);
        expect(pickShippingLine(customQuote, [courier, customQuote, pickup])).toBe(courier);
    });

    test('with only pickup and the custom quote offered, the first line is the custom quote', () => {
        const ordered = orderShippingLines([pickup, customQuote]);
        expect(pickShippingLine(undefined, ordered)).toBe(customQuote);
        expect(pickShippingLine(pickup, ordered)).toBe(customQuote);
    });

    test('a remembered code wins when it is offered (also pickup, which the shopper chose)', () => {
        rememberShippingChoice(express);
        expect(pickShippingLine(courier, [courier, express, pickup])).toBe(express);
        rememberShippingChoice(pickup);
        expect(pickShippingLine(courier, [courier, express, pickup])).toBe(pickup);
        expect(pickShippingLine(pickup, [courier, express, pickup])).toBe(pickup);
    });

    test('a remembered code is found when the id changed', () => {
        rememberShippingChoice(express);
        expect(pickShippingLine(courier, [{...courier, id: '10'}, {...express, id: '11'}])?.id).toBe('11');
    });

    test('a remembered code that is gone falls back to Bold\'s line, then to the first line', () => {
        rememberShippingChoice(express);
        expect(pickShippingLine(courier, [courier, pickup])).toBe(courier);
        expect(pickShippingLine(pickup, [courier, pickup])).toBe(courier);
    });

    test('nothing offered gives nothing', () => {
        expect(pickShippingLine(courier, [])).toBeUndefined();
        expect(pickShippingLine(courier, undefined)).toBeUndefined();
    });

    test('picking never sets the remembered code', () => {
        pickShippingLine(undefined, [courier, pickup]);
        pickShippingLine(pickup, [courier, pickup]);
        expect(getRememberedShippingCode()).toBe('');
    });
});

describe('rememberShippingChoice', () => {
    beforeEach(() => {
        forgetShippingChoice();
    });

    test('stores the code of the clicked line', () => {
        rememberShippingChoice(courier);
        expect(getRememberedShippingCode()).toBe('COURIER-FLAT-FEE');
    });

    test('ignores a line without a code', () => {
        rememberShippingChoice(courier);
        rememberShippingChoice({...express, code: ''});
        rememberShippingChoice(undefined);
        expect(getRememberedShippingCode()).toBe('COURIER-FLAT-FEE');
    });
});

describe('rememberWalletShippingTap', () => {
    beforeEach(() => {
        forgetShippingChoice();
    });

    test('remembers an option that differs from the one the sheet shows', () => {
        setShippingShownToSheet(courier);
        rememberWalletShippingTap(express);
        expect(getRememberedShippingCode()).toBe('COURIER-QUOTE|7|EXP');
    });

    test('does not remember the option the sheet shows (matched by code)', () => {
        setShippingShownToSheet(courier);
        rememberWalletShippingTap({...courier, id: 'other'});
        expect(getRememberedShippingCode()).toBe('');
    });

    test('does not remember anything before a sheet was shown a selected line', () => {
        rememberWalletShippingTap(express);
        setShippingShownToSheet(undefined);
        rememberWalletShippingTap(express);
        expect(getRememberedShippingCode()).toBe('');
    });
});

describe('isSameShippingAmount', () => {
    test.each([
        [2500, 2500, true],
        ['2500', 2500, true],
        ['2500.00', 2500, true],
        [0, 0, true],
        ['0', 0, true],
        [2500, 4000, false],
        [0, 2500, false],
        [2500, 0, false],
        [undefined, undefined, false],
        [null, null, false],
        ['', '', false],
        ['', 0, false],
        ['abc', 'abc', false],
        [NaN, NaN, false],
    ])('%p and %p: %p', (a, b, expected) => {
        expect(isSameShippingAmount(a, b)).toBe(expected);
    });
});
