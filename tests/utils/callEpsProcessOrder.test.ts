import {mocked} from 'jest-mock';
import {stateMock} from 'src/mocks';
import {displayOrderProcessingScreen, processOrder, validateAddressesBeforeOrder} from 'src/library';
import {actionClearErrors, actionShowHideOverlayContent} from 'src/action';
import {ITotals} from 'src/types';
import {callEpsProcessOrder, isOnlyFlashError} from 'src/utils';
import {ILifeField} from '@boldcommerce/checkout-frontend-library';

jest.mock('src/action');
jest.mock('src/library/');
jest.mock('src/utils/isOnlyFlashError');

const processOrderMock = mocked(processOrder, true);
const isOnlyFlashErrorMock = mocked(isOnlyFlashError, true);

describe('testing validateCustomerOnLoad', () => {
    const dispatch = jest.fn();
    const getState = jest.fn();
    const historyMock = {replace: jest.fn()};
    const actionClearErrorsMock = jest.fn();

    const lifeFields: Array<ILifeField> = [
        {
            input_default: 'default',
            input_label: 'label',
            input_placeholder: 'placeholder',
            input_required: true,
            input_type: 'text',
            input_regex: null,
            location: 'customer_info',
            meta_data_field: 'test_meta_data_field',
            order_asc: 1,
            public_id: '1',
        }
    ];

    beforeEach(() => {
        jest.resetAllMocks();
        actionClearErrorsMock.mockReturnValue(actionClearErrorsMock);
        processOrderMock.mockReturnValue(jest.fn());
        isOnlyFlashErrorMock.mockReturnValue(true);
        dispatch.mockImplementation((action) => Promise.resolve(action === validateAddressesBeforeOrder ? {ok: true, revalidated: false} : undefined));
    });

    test('testing without amount zero', async () => {
        getState.mockReturnValue(stateMock);
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        const thunkCall = callEpsProcessOrder(historyMock, total, lifeFields);
        await thunkCall(dispatch, getState).then(() => {

            expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
            expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
            expect(processOrderMock).toHaveBeenCalledTimes(1);
        });
    });


    test('testing without eps payemnt configured', async () => {
        getState.mockReturnValue(stateMock);
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};

        const thunkCall = callEpsProcessOrder(historyMock, total, lifeFields);
        await thunkCall(dispatch, getState).then(() => {

            expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
            expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
            expect(processOrderMock).toHaveBeenCalledTimes(0);
        });
    });

    test('testing with eps payemnt configured', async () => {
        const state = {...stateMock};
        state.appSetting.epsBoldPayment = {
            renderPayments: jest.fn(),
            renderWalletPayments: jest.fn(),
            getDataRequirements: jest.fn().mockReturnValue([]),
            tokenize: jest.fn().mockReturnValue(Promise.resolve()),
            isScaRequired: jest.fn().mockReturnValue(false),
            clearErrors: jest.fn(),
        };
        getState.mockReturnValue(state);

        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};

        const thunkCall = callEpsProcessOrder(historyMock, total, lifeFields);
        await thunkCall(dispatch, getState).then(() => {
            expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
            expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
            expect(processOrderMock).toHaveBeenCalledTimes(1);
        });
    });

    test('testing with eps payemnt configured with data requirement', async () => {
        const state = {...stateMock};
        state.appSetting.epsBoldPayment = {
            renderPayments: jest.fn(),
            renderWalletPayments: jest.fn(),
            getDataRequirements: jest.fn().mockReturnValue(['customer', 'billing_address', 'shipping_address', 'totals']),
            tokenize: jest.fn().mockReturnValue(Promise.resolve()),
            isScaRequired: jest.fn().mockReturnValue(false),
            clearErrors: jest.fn(),
        };
        getState.mockReturnValue(state);

        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};

        const thunkCall = callEpsProcessOrder(historyMock, total, lifeFields);
        await thunkCall(dispatch, getState).then(() => {
            expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
            expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
            expect(processOrderMock).toHaveBeenCalledTimes(1);
        });
    });

    test('testing with eps payemnt configured with data requirement and exception', async () => {
        const state = {...stateMock};
        state.appSetting.epsBoldPayment = {
            renderPayments: jest.fn(),
            renderWalletPayments: jest.fn(),
            getDataRequirements: jest.fn().mockReturnValue(['customer', 'billing_address', 'shipping_address', 'totals']),
            tokenize: jest.fn().mockReturnValue(Promise.reject()),
            isScaRequired: jest.fn().mockReturnValue(false),
            clearErrors: jest.fn()
        };
        getState.mockReturnValue(state);

        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};

        const thunkCall = callEpsProcessOrder(historyMock, total, lifeFields);
        await thunkCall(dispatch, getState).then(() => {
            expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
            expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
            expect(processOrderMock).toHaveBeenCalledTimes(0);
        });
    });

    test('revalidates the addresses first and goes on when they are valid', async () => {
        getState.mockReturnValue(stateMock);
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        await callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(validateAddressesBeforeOrder);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('blocks the order and hides the overlay when the address revalidation fails', async () => {
        getState.mockReturnValue(stateMock);
        dispatch.mockImplementation((action) => Promise.resolve(action === validateAddressesBeforeOrder ? {ok: false, revalidated: true} : undefined));
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        await callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(validateAddressesBeforeOrder);
        expect(actionShowHideOverlayContent).toHaveBeenCalledWith(false);
        expect(processOrderMock).toHaveBeenCalledTimes(0);
    });

    test('H2: after the addresses were revalidated the totals are recomputed from the state, not the click-time totals', async () => {
        // click-time totals say 2999 is due; Bold now holds a zero order total (e.g. shipping and taxes changed)
        const state = {...stateMock, data: {...stateMock.data, application_state: {...stateMock.data.application_state, order_total: 0, payments: [], taxes: [], line_items: [], discounts: []}}};
        state.appSetting = {...state.appSetting, epsBoldPayment: null};
        getState.mockReturnValue(state);
        dispatch.mockImplementation((action) => Promise.resolve(action === validateAddressesBeforeOrder ? {ok: true, revalidated: true} : undefined));
        const clickTotals: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:2999, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};

        await callEpsProcessOrder(historyMock, clickTotals, lifeFields)(dispatch, getState);

        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(processOrderMock.mock.calls[0][1]).toEqual(expect.objectContaining({totalOrder: 0, totalAmountDue: 0}));
    });

    test('H2: tokenize gets the recomputed totals after a revalidation', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.resolve());
        const state = {...stateMock, data: {...stateMock.data, application_state: {...stateMock.data.application_state, order_total: 5000, payments: [], taxes: [{value: 700, name: 'tax'}], line_items: [], discounts: []}}};
        state.appSetting = {...state.appSetting, epsBoldPayment: {
            renderPayments: jest.fn(), renderWalletPayments: jest.fn(), getDataRequirements: jest.fn().mockReturnValue(['totals']),
            tokenize, isScaRequired: jest.fn().mockReturnValue(false), clearErrors: jest.fn(),
        }};
        getState.mockReturnValue(state);
        dispatch.mockImplementation((action) => Promise.resolve(action === validateAddressesBeforeOrder ? {ok: true, revalidated: true} : undefined));
        const clickTotals: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:2999, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};

        await callEpsProcessOrder(historyMock, clickTotals, lifeFields)(dispatch, getState);

        expect(tokenize).toHaveBeenCalledWith({totals: expect.objectContaining({order_total: 5000, order_balance: 5000, taxes_total: 700})});
    });

    test('keeps the click-time totals when nothing needed revalidating', async () => {
        getState.mockReturnValue(stateMock);
        const clickTotals: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        await callEpsProcessOrder(historyMock, clickTotals, lifeFields)(dispatch, getState);

        expect(processOrderMock.mock.calls[0][1]).toBe(clickTotals);
    });

    test('I1: a second click or Enter while the addresses are being checked does nothing', async () => {
        getState.mockReturnValue(stateMock);
        let release: (value: {ok: boolean, revalidated: boolean}) => void = () => undefined;
        dispatch.mockImplementation((action) => action === validateAddressesBeforeOrder
            ? new Promise(resolve => { release = resolve; })
            : Promise.resolve(undefined));
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        const first = callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState);
        await callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState);
        expect(dispatch.mock.calls.filter(call => call[0] === validateAddressesBeforeOrder)).toHaveLength(1);

        release({ok: true, revalidated: false});
        await first;
        expect(processOrderMock).toHaveBeenCalledTimes(1);

        // and the next order attempt is not blocked once the check has finished
        dispatch.mockImplementation((action) => Promise.resolve(action === validateAddressesBeforeOrder ? {ok: true, revalidated: false} : undefined));
        await callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState);
        expect(processOrderMock).toHaveBeenCalledTimes(2);
    });

    test('the in-flight flag is released when the check throws', async () => {
        getState.mockReturnValue({...stateMock, overlay: {...stateMock.overlay, shown: true, inverted: true}});
        dispatch.mockImplementation((action) => action === validateAddressesBeforeOrder ? Promise.reject(new Error('boom')) : Promise.resolve(undefined));
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        await expect(callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState)).rejects.toThrow('boom');
        // N2: the processing overlay does not stay up
        expect(actionShowHideOverlayContent).toHaveBeenCalledWith(false);

        dispatch.mockImplementation((action) => Promise.resolve(action === validateAddressesBeforeOrder ? {ok: true, revalidated: false} : undefined));
        await callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('I7: when the guard throws after a fatal error screen was shown, that screen stays', async () => {
        getState.mockReturnValue({...stateMock, overlay: {...stateMock.overlay, shown: true, inverted: false, header: 'Looks like something went wrong'}});
        dispatch.mockImplementation((action) => action === validateAddressesBeforeOrder ? Promise.reject(new Error('FatalError')) : Promise.resolve(undefined));
        const total: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};

        await expect(callEpsProcessOrder(historyMock, total, lifeFields)(dispatch, getState)).rejects.toThrow('FatalError');

        expect(actionShowHideOverlayContent).not.toHaveBeenCalled();
        expect(processOrderMock).not.toHaveBeenCalled();
    });

});
