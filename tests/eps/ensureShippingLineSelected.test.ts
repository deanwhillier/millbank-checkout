import {mocked} from 'jest-mock';
import {
    baseReturnObject,
    changeShippingLine,
    estimateTaxes,
    getOrderInitialData,
    getRefreshedApplicationState,
    getShipping,
    getShippingAddress,
    getShippingLines,
    IShippingLine,
    setTaxes,
} from '@boldcommerce/checkout-frontend-library';
import {confirmShippingLineOnOrder, ensureShippingLineSelected, fetchShippingLinesBeforeApproval, requireShippingBeforeApproval, requireShippingBeforePayment} from 'src/eps/ensureShippingLineSelected';
import {getWalletOrderTotalShown, isWalletOrderTotalStale, markWalletOrderTotalStale, resetWalletOrderTotal, setWalletOrderTotalShown} from 'src/eps/walletOrderTotal';
import {verifyShippingBeforePayment} from 'src/library/verifyShippingBeforePayment';
import {API_RETRY} from 'src/constants';
import {initialDataMock} from 'src/mocks';
import {actionAddError} from 'src/action';
import {SHIPPING_NOT_READY_MESSAGE} from 'src/library/verifyShippingBeforePayment';
import {forgetShippingChoice, getRememberedShippingCode, rememberShippingChoice} from 'src/utils/shippingLineChoice';

jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('@boldcommerce/checkout-frontend-library/lib/order');
jest.mock('@boldcommerce/checkout-frontend-library/lib/shipping');
jest.mock('@boldcommerce/checkout-frontend-library/lib/taxes');
jest.mock('src/library/verifyShippingBeforePayment', () => ({
    ...jest.requireActual('src/library/verifyShippingBeforePayment'),
    verifyShippingBeforePayment: jest.fn(),
}));
jest.mock('src/action/appAction');

const getOrderInitialDataMock = mocked(getOrderInitialData, true);
const getShippingMock = mocked(getShipping, true);
const getRefreshedApplicationStateMock = mocked(getRefreshedApplicationState, true);
const getShippingAddressMock = mocked(getShippingAddress, true);
const getShippingLinesMock = mocked(getShippingLines, true);
const changeShippingLineMock = mocked(changeShippingLine, true);
const estimateTaxesMock = mocked(estimateTaxes, true);
const setTaxesMock = mocked(setTaxes, true);
const verifyShippingBeforePaymentMock = mocked(verifyShippingBeforePayment, true);

const lineA: IShippingLine = {id: 'a', description: 'A', amount: 100, code: ''};
const lineB: IShippingLine = {id: 'b', description: 'B', amount: 200, code: ''};
const pickupLine: IShippingLine = {id: 'p', description: 'Pickup – Free', amount: 0, code: 'PICKUP'};
const quoteLine: IShippingLine = {id: 'q', description: 'Request a custom shipping quote', amount: 0, code: 'CUSTOM-QUOTE'};
const courierLine: IShippingLine = {id: 'c', description: 'Courier', amount: 25, code: 'COURIER-FLAT-FEE'};
const offered = (...lines: Array<IShippingLine>) => ({selected_shipping: null, available_shipping_lines: lines, taxes: [], discounts: []});
const ok = {...baseReturnObject, success: true};
const failed = {...baseReturnObject, success: false};

function initialData(requiresShipping: boolean, rsaEnabled: boolean) {
    return {
        ...initialDataMock.initial_data,
        requires_shipping: requiresShipping,
        general_settings: {
            ...initialDataMock.initial_data.general_settings,
            checkout_process: {...initialDataMock.initial_data.general_settings.checkout_process, rsa_enabled: rsaEnabled},
        },
    };
}

describe('testing ensureShippingLineSelected', () => {
    beforeEach(() => {
        jest.resetAllMocks();
        getOrderInitialDataMock.mockReturnValue(initialData(true, false));
        getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [lineA, lineB], taxes: [], discounts: []} as never);
        getShippingAddressMock.mockReturnValue(initialDataMock.application_state.addresses.shipping);
        changeShippingLineMock.mockResolvedValue(ok);
        setTaxesMock.mockResolvedValue(ok);
        estimateTaxesMock.mockResolvedValue(ok);
    });

    test('does nothing when the order does not ship', async () => {
        getOrderInitialDataMock.mockReturnValue(initialData(false, false));
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).not.toHaveBeenCalled();
    });

    test('does nothing when no lines are offered', async () => {
        getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [], taxes: [], discounts: []} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).not.toHaveBeenCalled();
    });

    test('keeps an offered selected line and remembers it', async () => {
        getShippingMock.mockReturnValue({selected_shipping: lineB, available_shipping_lines: [lineA, lineB], taxes: [], discounts: []} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).not.toHaveBeenCalled();
    });

    test('selects the first offered line by id and sets taxes when rsa is off', async () => {
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('a', API_RETRY);
        expect(setTaxesMock).toHaveBeenCalledWith(API_RETRY);
        expect(estimateTaxesMock).not.toHaveBeenCalled();
    });

    test('estimates taxes when rsa is on', async () => {
        getOrderInitialDataMock.mockReturnValue(initialData(true, true));
        await ensureShippingLineSelected();
        expect(estimateTaxesMock).toHaveBeenCalledWith(initialDataMock.application_state.addresses.shipping, API_RETRY);
        expect(setTaxesMock).not.toHaveBeenCalled();
    });

    test('replaces a selected line that is no longer offered', async () => {
        getShippingMock.mockReturnValue({selected_shipping: {...lineB, id: 'gone'}, available_shipping_lines: [lineA], taxes: [], discounts: []} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('a', API_RETRY);
    });

    test('throws when the line cannot be set', async () => {
        changeShippingLineMock.mockResolvedValue(failed);
        await expect(ensureShippingLineSelected()).rejects.toThrow('Unable to set the shipping method');
    });

    test('throws when the taxes cannot be updated', async () => {
        setTaxesMock.mockResolvedValue(failed);
        await expect(ensureShippingLineSelected()).rejects.toThrow('Unable to update the taxes');
    });
});

describe('testing confirmShippingLineOnOrder', () => {
    beforeEach(() => {
        jest.resetAllMocks();
        getOrderInitialDataMock.mockReturnValue(initialData(true, false));
        getRefreshedApplicationStateMock.mockResolvedValue(ok);
        getShippingMock.mockReturnValue({selected_shipping: lineA, available_shipping_lines: [lineA, lineB], taxes: [], discounts: []} as never);
    });

    test('passes when an offered line is selected', async () => {
        await expect(confirmShippingLineOnOrder()).resolves.toBeUndefined();
    });

    test('passes when the order does not ship', async () => {
        getOrderInitialDataMock.mockReturnValue(initialData(false, false));
        getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [], taxes: [], discounts: []} as never);
        await expect(confirmShippingLineOnOrder()).resolves.toBeUndefined();
    });

    test('throws when no line is selected, and never posts a line or taxes', async () => {
        getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [lineA], taxes: [], discounts: []} as never);
        await expect(confirmShippingLineOnOrder()).rejects.toThrow('Shipping is not on the order');
        expect(changeShippingLineMock).not.toHaveBeenCalled();
        expect(setTaxesMock).not.toHaveBeenCalled();
        expect(estimateTaxesMock).not.toHaveBeenCalled();
    });

    test('throws when the selected line is not offered', async () => {
        getShippingMock.mockReturnValue({selected_shipping: {...lineB, id: 'gone'}, available_shipping_lines: [lineA], taxes: [], discounts: []} as never);
        await expect(confirmShippingLineOnOrder()).rejects.toThrow('Shipping is not on the order');
    });

    test('throws when the order cannot be read', async () => {
        getRefreshedApplicationStateMock.mockResolvedValue(failed);
        await expect(confirmShippingLineOnOrder()).rejects.toThrow('Unable to read the order');
    });
});

describe('testing requireShippingBeforePayment', () => {
    const dispatch = jest.fn();
    const totals = (totalOrder: number) => ({ok: true, totals: {totalOrder}});
    beforeEach(() => {
        jest.resetAllMocks();
        resetWalletOrderTotal();
        verifyShippingBeforePaymentMock.mockReturnValue('thunk' as never);
    });

    test('resolves when the check is ok and only reads: nothing is restored', async () => {
        dispatch.mockResolvedValue(totals(5000));
        await expect(requireShippingBeforePayment(dispatch)).resolves.toBeUndefined();
        expect(verifyShippingBeforePaymentMock).toHaveBeenCalledWith({holdSdkUpdate: true});
        expect(dispatch).toHaveBeenCalledWith('thunk');
        expect(changeShippingLineMock).not.toHaveBeenCalled();
    });

    test('throws when the check is not ok', async () => {
        dispatch.mockResolvedValue({ok: false});
        await expect(requireShippingBeforePayment(dispatch)).rejects.toThrow('Shipping is not on the order');
    });

    test('throws when Bold total is not the amount the wallet showed', async () => {
        setWalletOrderTotalShown(5000);
        dispatch.mockResolvedValue(totals(5500));
        await expect(requireShippingBeforePayment(dispatch)).rejects.toThrow('The order total changed after the wallet showed it');
    });

    test('passes when Bold total is the amount the wallet showed', async () => {
        setWalletOrderTotalShown(5000);
        dispatch.mockResolvedValue(totals(5000));
        await expect(requireShippingBeforePayment(dispatch)).resolves.toBeUndefined();
    });

    test('with no amount shown (PayPal through Bold) only the line is checked', async () => {
        dispatch.mockResolvedValue(totals(5500));
        await expect(requireShippingBeforePayment(dispatch)).resolves.toBeUndefined();
    });

    test('at approval the amount shown is cleared, pass or fail', async () => {
        setWalletOrderTotalShown(5000);
        dispatch.mockResolvedValue(totals(5500));
        await expect(requireShippingBeforeApproval(dispatch)).rejects.toThrow();
        expect(getWalletOrderTotalShown()).toBeUndefined();
        expect(isWalletOrderTotalStale()).toBe(false);
    });

    test('S1: a recorded amount that went stale fails closed, even when Bold total equals it', async () => {
        setWalletOrderTotalShown(5000);
        markWalletOrderTotalStale();
        dispatch.mockResolvedValue(totals(5000));
        await expect(requireShippingBeforePayment(dispatch)).rejects.toThrow('The order changed after the wallet showed its amount');
    });

    test('S1: a fresh amount recorded after the page change passes again', async () => {
        setWalletOrderTotalShown(5000);
        markWalletOrderTotalStale();
        setWalletOrderTotalShown(5500);
        dispatch.mockResolvedValue(totals(5500));
        await expect(requireShippingBeforePayment(dispatch)).resolves.toBeUndefined();
    });

    test('S1: never recorded is not stale: a page change before the check does not block it', async () => {
        markWalletOrderTotalStale();
        dispatch.mockResolvedValue(totals(5500));
        await expect(requireShippingBeforePayment(dispatch)).resolves.toBeUndefined();
    });

    test('nit: the payment SDK is told the total only after the comparison passes', async () => {
        const send = jest.fn();
        setWalletOrderTotalShown(5000);
        dispatch.mockResolvedValue({ok: true, totals: {totalOrder: 5500}, sendTotalToPaymentSdk: send});
        await expect(requireShippingBeforePayment(dispatch)).rejects.toThrow();
        expect(send).not.toHaveBeenCalled();

        dispatch.mockResolvedValue({ok: true, totals: {totalOrder: 5000}, sendTotalToPaymentSdk: send});
        await requireShippingBeforePayment(dispatch);
        expect(send).toHaveBeenCalledTimes(1);
    });
});

describe('ensureShippingLineSelected: order and remembered choice', () => {
    beforeEach(() => {
        jest.resetAllMocks();
        forgetShippingChoice();
        getOrderInitialDataMock.mockReturnValue(initialData(true, false));
        getShippingAddressMock.mockReturnValue(initialDataMock.application_state.addresses.shipping);
        changeShippingLineMock.mockResolvedValue(ok);
        setTaxesMock.mockResolvedValue(ok);
    });

    test('with no selection and Bold sending pickup first, the first line after the reorder is selected, not pickup', async () => {
        getShippingMock.mockReturnValue({...offered(pickupLine, courierLine)} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('c', API_RETRY);
    });

    test('pickup and the custom quote, both $0: the custom quote is first, pickup last', async () => {
        getShippingMock.mockReturnValue({...offered(pickupLine, quoteLine)} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('q', API_RETRY);
    });

    test('pickup that Bold selected and nobody chose is switched to the first line', async () => {
        getShippingMock.mockReturnValue({...offered(courierLine, pickupLine), selected_shipping: pickupLine} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('c', API_RETRY);
        expect(getRememberedShippingCode()).toBe('');
    });

    test('pickup the shopper chose is kept', async () => {
        rememberShippingChoice(pickupLine);
        getShippingMock.mockReturnValue({...offered(courierLine, pickupLine), selected_shipping: pickupLine} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).not.toHaveBeenCalled();
    });

    test('the remembered code is selected again when the lines changed', async () => {
        rememberShippingChoice(courierLine);
        getShippingMock.mockReturnValue({...offered({...quoteLine}, {...courierLine, id: 'c2'}, pickupLine), selected_shipping: quoteLine} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('c2', API_RETRY);
    });

    test('a selected line with the id of an offered line but another code is not that line: the first line is set', async () => {
        getShippingMock.mockReturnValue({...offered(courierLine, pickupLine), selected_shipping: {...pickupLine, id: 'c'}} as never);
        await ensureShippingLineSelected();
        expect(changeShippingLineMock).toHaveBeenCalledWith('c', API_RETRY);
    });

    test('confirmShippingLineOnOrder compares id and code and never changes the line', async () => {
        getRefreshedApplicationStateMock.mockResolvedValue(ok);
        getShippingMock.mockReturnValue({...offered(courierLine, pickupLine), selected_shipping: {...pickupLine, id: 'c'}} as never);
        await expect(confirmShippingLineOnOrder()).rejects.toThrow('Shipping is not on the order');
        getShippingMock.mockReturnValue({...offered(courierLine, pickupLine), selected_shipping: pickupLine} as never);
        await expect(confirmShippingLineOnOrder()).resolves.toBeUndefined();
        expect(changeShippingLineMock).not.toHaveBeenCalled();
    });
});

describe('testing fetchShippingLinesBeforeApproval', () => {
    beforeEach(() => {
        jest.resetAllMocks();
    });

    test('fetches the shipping options once, with retries, and never changes the line or the taxes', async () => {
        getShippingLinesMock.mockResolvedValue(ok);
        await expect(fetchShippingLinesBeforeApproval()).resolves.toBeUndefined();
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
        expect(getShippingLinesMock).toHaveBeenCalledWith(API_RETRY);
        expect(changeShippingLineMock).not.toHaveBeenCalled();
        expect(setTaxesMock).not.toHaveBeenCalled();
        expect(estimateTaxesMock).not.toHaveBeenCalled();
    });

    test('throws when the options can not be fetched', async () => {
        getShippingLinesMock.mockResolvedValue(failed);
        await expect(fetchShippingLinesBeforeApproval()).rejects.toThrow('Unable to fetch the shipping options');
    });
});

describe('testing requireShippingBeforeApproval', () => {
    const dispatch = jest.fn();
    const totals = (totalOrder: number) => ({ok: true, totals: {totalOrder}});
    beforeEach(() => {
        jest.resetAllMocks();
        resetWalletOrderTotal();
        verifyShippingBeforePaymentMock.mockReturnValue('thunk' as never);
        mocked(actionAddError, true).mockImplementation(((error: unknown) => ({type: 'add-error', error})) as never);
    });

    test('fetches the options for the full address, then runs the check with the offered amount required; nothing is changed', async () => {
        const order: Array<string> = [];
        getShippingLinesMock.mockImplementation(async () => (order.push('fetch'), ok));
        verifyShippingBeforePaymentMock.mockImplementation((() => (order.push('verify'), 'thunk')) as never);
        dispatch.mockResolvedValue(totals(5000));

        await expect(requireShippingBeforeApproval(dispatch)).resolves.toBeUndefined();

        expect(order).toEqual(['fetch', 'verify']);
        expect(getShippingLinesMock).toHaveBeenCalledWith(API_RETRY);
        expect(verifyShippingBeforePaymentMock).toHaveBeenCalledWith({requireOfferedAmount: true, holdSdkUpdate: true});
        expect(changeShippingLineMock).not.toHaveBeenCalled();
        expect(setTaxesMock).not.toHaveBeenCalled();
        expect(estimateTaxesMock).not.toHaveBeenCalled();
    });

    test('a failed fetch shows the shipping error, stops before the check and clears the amount shown', async () => {
        setWalletOrderTotalShown(5000);
        getShippingLinesMock.mockResolvedValue(failed);

        await expect(requireShippingBeforeApproval(dispatch)).rejects.toThrow('Unable to fetch the shipping options');

        expect(verifyShippingBeforePaymentMock).not.toHaveBeenCalled();
        expect(dispatch).toHaveBeenCalledWith({type: 'add-error', error: expect.objectContaining({message: SHIPPING_NOT_READY_MESSAGE})});
        expect(getWalletOrderTotalShown()).toBeUndefined();
        expect(isWalletOrderTotalStale()).toBe(false);
    });

    test('a stale amount stays blocked and the amount is cleared after the check', async () => {
        getShippingLinesMock.mockResolvedValue(ok);
        setWalletOrderTotalShown(5000);
        dispatch.mockResolvedValue(totals(5500));
        await expect(requireShippingBeforeApproval(dispatch)).rejects.toThrow('The order total changed after the wallet showed it');
        expect(getWalletOrderTotalShown()).toBeUndefined();
    });
});
