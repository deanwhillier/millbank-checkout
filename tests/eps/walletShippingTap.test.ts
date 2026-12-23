import {mocked} from 'jest-mock';
import {
    baseReturnObject,
    changeShippingLine,
    estimateShippingLines,
    estimateTaxes,
    getOrderInitialData,
    getShipping,
    getShippingLines,
    IShippingLine,
    setTaxes,
} from '@boldcommerce/checkout-frontend-library';
import {updateOnShippingContactSelected} from 'src/eps/updateOnShippingContactSelected';
import {braintreeAppleUpdateOrder, braintreeGoogleUpdateOrder, braintreePaypalUpdateOrder, onUpdatePaymentOrder, stripeUpdateOrder} from 'src/eps';
import {ensureShippingLineSelected} from 'src/eps/ensureShippingLineSelected';
import {callShippingAddressEndpoint} from 'src/utils';
import {initialDataMock} from 'src/mocks';
import {forgetShippingChoice, getRememberedShippingCode, rememberShippingChoice, setShippingShownToSheet} from 'src/utils/shippingLineChoice';

jest.mock('src/utils/callShippingAddressEndpoint');
jest.mock('src/eps/onRequireOrderData');
jest.mock('@boldcommerce/checkout-frontend-library/lib/shipping');
jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('@boldcommerce/checkout-frontend-library/lib/taxes');
jest.mock('@boldcommerce/checkout-frontend-library/lib/address');

const getShippingMock = mocked(getShipping, true);
const getOrderInitialDataMock = mocked(getOrderInitialData, true);
const changeShippingLineMock = mocked(changeShippingLine, true);
const getShippingLinesMock = mocked(getShippingLines, true);
const setTaxesMock = mocked(setTaxes, true);
const estimateShippingLinesMock = mocked(estimateShippingLines, true);
const estimateTaxesMock = mocked(estimateTaxes, true);
const callShippingAddressEndpointMock = mocked(callShippingAddressEndpoint, true);

const courier: IShippingLine = {id: 'c1', description: 'Courier', amount: 25, code: 'COURIER-FLAT-FEE'};
const express: IShippingLine = {id: 'e1', description: 'Express', amount: 40, code: 'COURIER-QUOTE|7|EXP'};
const pickup: IShippingLine = {id: 'p1', description: 'Pickup – Free', amount: 0, code: 'PICKUP'};
const customQuote: IShippingLine = {id: 'q1', description: 'Request a custom shipping quote', amount: 0, code: 'CUSTOM-QUOTE'};
const offered = [courier, express, customQuote, pickup];
const ok = {...baseReturnObject, success: true};

// each wallet handler, given the line the shopper taps in the sheet's own option list
const handlers: Array<{name: string, tap: (line: IShippingLine) => Promise<unknown>}> = [
    {name: 'ppcp Apple Pay / Google Pay (onUpdatePaymentOrder)', tap: line => onUpdatePaymentOrder('ppcp', {
        require_order_data: ['totals'],
        payment_data: {payment_type: 'apple', shipping_options: {identifier: line.id}},
    } as never)},
    {name: 'Braintree Apple Pay', tap: line => braintreeAppleUpdateOrder({
        payment_data: {payment_type: 'apple', shipping_options: {identifier: line.id}},
    } as never)},
    {name: 'Braintree Google Pay', tap: line => braintreeGoogleUpdateOrder({
        payment_data: {payment_type: 'google', shipping_address: {}, shipping_options: {id: line.id}},
    } as never)},
    {name: 'Braintree PayPal', tap: line => braintreePaypalUpdateOrder({
        payment_data: {payment_type: 'paypal', shipping_options: {label: line.description, id: line.id}},
    } as never)},
    {name: 'Stripe', tap: line => stripeUpdateOrder({
        payment_data: {shipping_options: {id: line.id, label: line.description}},
    } as never)},
];

describe('a shipping option tapped in a wallet sheet is the shopper\'s choice', () => {
    // what Bold holds after the tap: the tapped line is selected
    let held: IShippingLine;

    beforeEach(() => {
        jest.resetAllMocks();
        forgetShippingChoice();
        getOrderInitialDataMock.mockReturnValue({...initialDataMock.initial_data, requires_shipping: true});
        held = courier;
        // the sheet was last told that the courier line is selected
        setShippingShownToSheet(courier);
        getShippingMock.mockImplementation(() => ({selected_shipping: held, available_shipping_lines: offered, taxes: [], discounts: []}));
        changeShippingLineMock.mockImplementation(async (id: string) => {
            held = offered.find(line => line.id === id) as IShippingLine;
            return ok;
        });
        callShippingAddressEndpointMock.mockResolvedValue(ok);
        getShippingLinesMock.mockResolvedValue(ok);
        setTaxesMock.mockResolvedValue(ok);
        estimateTaxesMock.mockResolvedValue(ok);
        estimateShippingLinesMock.mockResolvedValue(ok);
    });

    describe.each(handlers)('$name', ({tap}) => {
        test('a tap on pickup is remembered and ensureShippingLineSelected keeps it', async () => {
            await tap(pickup);
            expect(getRememberedShippingCode()).toBe('PICKUP');
            changeShippingLineMock.mockClear();

            await ensureShippingLineSelected();

            expect(changeShippingLineMock).not.toHaveBeenCalled();
            expect(held).toBe(pickup);
        });

        test('a tap on the custom quote is kept too', async () => {
            await tap(customQuote);
            await ensureShippingLineSelected();
            expect(held).toBe(customQuote);
        });

        test('an update that carries the option the sheet already shows is not a tap: an unchosen custom quote or pickup still moves to the first line', async () => {
            for (const shown of [customQuote, pickup]) {
                forgetShippingChoice();
                setShippingShownToSheet(shown);
                held = shown;

                await tap(shown);
                expect(getRememberedShippingCode()).toBe('');
                await ensureShippingLineSelected();

                expect(held).toBe(courier);
                expect(getRememberedShippingCode()).toBe('');
            }
        });

        test('an update that carries the shown option keeps an earlier page click', async () => {
            rememberShippingChoice(express);
            setShippingShownToSheet(courier);
            held = courier;
            await tap(courier);
            expect(getRememberedShippingCode()).toBe('COURIER-QUOTE|7|EXP');
            await ensureShippingLineSelected();
            expect(held).toBe(express);
        });

        test('a tap on another line after a page click ends on the tapped line', async () => {
            rememberShippingChoice(courier);
            await tap(express);
            expect(getRememberedShippingCode()).toBe('COURIER-QUOTE|7|EXP');
            changeShippingLineMock.mockClear();

            await ensureShippingLineSelected();

            expect(changeShippingLineMock).not.toHaveBeenCalled();
            expect(held).toBe(express);
        });
    });

    test('without a tap, pickup that Bold holds is still switched (nobody chose it)', async () => {
        held = pickup;
        await ensureShippingLineSelected();
        expect(held).toBe(courier);
    });
});

// the first pick (Bold holds no selected line) honours the remembered code, else takes the first line after the reorder
const addressHandlers: Array<{name: string, update: () => Promise<unknown>}> = [
    {name: 'wallet contact update', update: () => updateOnShippingContactSelected(initialDataMock.application_state.addresses.shipping)},
    {name: 'Braintree Google Pay', update: () => braintreeGoogleUpdateOrder({payment_data: {payment_type: 'google', shipping_address: {}}} as never)},
    {name: 'Braintree PayPal', update: () => braintreePaypalUpdateOrder({payment_data: {payment_type: 'paypal', shipping_address: {city: 'Toronto', country_code: 'CA', postal_code: 'M5V2T6', state: 'ON'}}} as never)},
    {name: 'Stripe', update: () => stripeUpdateOrder({payment_data: {shipping_address: {city: 'Toronto', country: 'CA', postalCode: 'M5V2T6', region: 'ON', recipient: 'A B'}}} as never)},
];

describe.each(addressHandlers)('first pick after a wallet address update: $name', ({update}) => {
    const pickupFirst = [pickup, courier, express];

    beforeEach(() => {
        jest.resetAllMocks();
        forgetShippingChoice();
        getOrderInitialDataMock.mockReturnValue({...initialDataMock.initial_data, requires_shipping: true});
        getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: pickupFirst, taxes: [], discounts: []} as never);
        changeShippingLineMock.mockResolvedValue(ok);
        callShippingAddressEndpointMock.mockResolvedValue(ok);
        getShippingLinesMock.mockResolvedValue(ok);
        setTaxesMock.mockResolvedValue(ok);
        estimateTaxesMock.mockResolvedValue(ok);
        estimateShippingLinesMock.mockResolvedValue(ok);
    });

    test('with no memory it picks the first line after the reorder, not the pickup line Bold sent first, and sets no memory', async () => {
        await update();
        expect(changeShippingLineMock.mock.calls[0][0]).toBe('c1');
        expect(getRememberedShippingCode()).toBe('');
    });

    test('with a remembered code it picks that line', async () => {
        rememberShippingChoice(express);
        await update();
        expect(changeShippingLineMock.mock.calls[0][0]).toBe('e1');
    });
});
