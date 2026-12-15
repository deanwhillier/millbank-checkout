import {mocked} from 'jest-mock';
import {
    baseReturnObject,
    changeShippingLine,
    estimateTaxes,
    getOrderInitialData,
    getRefreshedApplicationState,
    getShipping,
    getShippingAddress,
    IShippingLine,
    setTaxes,
} from '@boldcommerce/checkout-frontend-library';
import {confirmShippingLineOnOrder, ensureShippingLineSelected, requireShippingBeforeApproval, requireShippingBeforePayment} from 'src/eps/ensureShippingLineSelected';
import {getWalletOrderTotalShown, isWalletOrderTotalStale, markWalletOrderTotalStale, resetWalletOrderTotal, setWalletOrderTotalShown} from 'src/eps/walletOrderTotal';
import {verifyShippingBeforePayment} from 'src/library/verifyShippingBeforePayment';
import {API_RETRY} from 'src/constants';
import {initialDataMock} from 'src/mocks';

jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('@boldcommerce/checkout-frontend-library/lib/order');
jest.mock('@boldcommerce/checkout-frontend-library/lib/shipping');
jest.mock('@boldcommerce/checkout-frontend-library/lib/taxes');
jest.mock('src/library/verifyShippingBeforePayment');

const getOrderInitialDataMock = mocked(getOrderInitialData, true);
const getShippingMock = mocked(getShipping, true);
const getRefreshedApplicationStateMock = mocked(getRefreshedApplicationState, true);
const getShippingAddressMock = mocked(getShippingAddress, true);
const changeShippingLineMock = mocked(changeShippingLine, true);
const estimateTaxesMock = mocked(estimateTaxes, true);
const setTaxesMock = mocked(setTaxes, true);
const verifyShippingBeforePaymentMock = mocked(verifyShippingBeforePayment, true);

const lineA: IShippingLine = {id: 'a', description: 'A', amount: 100, code: ''};
const lineB: IShippingLine = {id: 'b', description: 'B', amount: 200, code: ''};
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
