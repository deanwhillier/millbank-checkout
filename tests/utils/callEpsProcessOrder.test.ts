import {mocked} from 'jest-mock';
import {stateMock} from 'src/mocks';
import {displayOrderProcessingScreen, processOrder, validateAddressesBeforeOrder, verifyShippingBeforePayment} from 'src/library';
import {actionAddError, actionClearErrors, actionShowHideOverlayContent} from 'src/action';
import {ITotals} from 'src/types';
import {callEpsProcessOrder, isOnlyFlashError, SHIPPING_CHANGED_MESSAGE} from 'src/utils';
import {ILifeField} from '@boldcommerce/checkout-frontend-library';

jest.mock('src/action');
jest.mock('src/library/');
jest.mock('src/utils/isOnlyFlashError');

const processOrderMock = mocked(processOrder, true);
const isOnlyFlashErrorMock = mocked(isOnlyFlashError, true);
const verifyShippingBeforePaymentMock = mocked(verifyShippingBeforePayment, true);
const verifyThunk = jest.fn();

describe('testing validateCustomerOnLoad', () => {
    const dispatch = jest.fn();
    const getState = jest.fn();
    const historyMock = {replace: jest.fn()};
    const actionClearErrorsMock = jest.fn();

    const paidTotals: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:2999, totalDiscounts:0, totalAmountDue:0};
    const dueTotals: ITotals = {totalSubtotal: 2999, totalFees:0, totalTaxes:0, totalAdditionalFees:0, totalOrder:0, totalPaid:0, totalDiscounts:0, totalAmountDue:2999};
    // the address guard and the shipping check are thunks: answer each with its own result
    const dispatchWith = (guard: unknown, shipping: unknown) => (action: unknown) =>
        Promise.resolve(action === validateAddressesBeforeOrder ? guard : (action === verifyThunk ? shipping : undefined));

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
        verifyShippingBeforePaymentMock.mockReturnValue(verifyThunk);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: paidTotals}));
    });

    test('testing without amount zero', async () => {
        getState.mockReturnValue(stateMock);

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
        expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('testing without eps payemnt configured', async () => {
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: null}};
        getState.mockReturnValue(state);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: dueTotals}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
        expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
        expect(processOrderMock).toHaveBeenCalledTimes(0);
    });

    const epsWith = (tokenize: jest.Mock, requirements: Array<string>) => ({
        renderPayments: jest.fn(), renderWalletPayments: jest.fn(), getDataRequirements: jest.fn().mockReturnValue(requirements),
        tokenize, isScaRequired: jest.fn().mockReturnValue(false), clearErrors: jest.fn(),
    });

    test('testing with eps payemnt configured', async () => {
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(jest.fn().mockReturnValue(Promise.resolve()), [])}};
        getState.mockReturnValue(state);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: dueTotals}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(actionClearErrors());
        expect(dispatch).toHaveBeenCalledWith(displayOrderProcessingScreen);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('testing with eps payemnt configured with data requirement', async () => {
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(jest.fn().mockReturnValue(Promise.resolve()), ['customer', 'billing_address', 'shipping_address', 'totals'])}};
        getState.mockReturnValue(state);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: dueTotals}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('testing with eps payemnt configured with data requirement and exception', async () => {
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(jest.fn().mockReturnValue(Promise.reject()), ['customer', 'billing_address', 'shipping_address', 'totals'])}};
        getState.mockReturnValue(state);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: dueTotals}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(processOrderMock).toHaveBeenCalledTimes(0);
    });

    test('revalidates the addresses first and goes on when they are valid', async () => {
        getState.mockReturnValue(stateMock);

        await callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(validateAddressesBeforeOrder);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('blocks the order and hides the overlay when the address revalidation fails, without reading shipping', async () => {
        getState.mockReturnValue(stateMock);
        dispatch.mockImplementation(dispatchWith({ok: false, revalidated: true}, {ok: true, totals: paidTotals}));

        await callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState);

        expect(dispatch).toHaveBeenCalledWith(validateAddressesBeforeOrder);
        expect(dispatch).not.toHaveBeenCalledWith(verifyThunk);
        expect(actionShowHideOverlayContent).toHaveBeenCalledWith(false);
        expect(processOrderMock).toHaveBeenCalledTimes(0);
    });

    test('shipping check: it runs on every order, after the address check and before anything is paid', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.resolve());
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, ['totals'])}};
        getState.mockReturnValue(state);
        const order: Array<unknown> = [];
        dispatch.mockImplementation((action) => {
            order.push(action);
            return Promise.resolve(action === validateAddressesBeforeOrder ? {ok: true, revalidated: false} : (action === verifyThunk ? {ok: true, totals: dueTotals} : undefined));
        });
        tokenize.mockImplementation(() => { order.push('tokenize'); return Promise.resolve(); });

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(verifyShippingBeforePaymentMock).toHaveBeenCalledWith();
        expect(order.indexOf(validateAddressesBeforeOrder)).toBeLessThan(order.indexOf(verifyThunk));
        expect(order.indexOf(verifyThunk)).toBeLessThan(order.indexOf('tokenize'));
    });

    test('shipping check fails: no tokenize, no order, the overlay is hidden', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.resolve());
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, [])}};
        getState.mockReturnValue(state);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: false}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(tokenize).not.toHaveBeenCalled();
        expect(processOrderMock).not.toHaveBeenCalled();
        expect(actionShowHideOverlayContent).toHaveBeenCalledWith(false);
    });

    test('a fatal tokenize error is never retried: tokenize runs once', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.reject(new Error('declined')));
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, [])}};
        getState.mockReturnValue(state);
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: dueTotals}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(tokenize).toHaveBeenCalledTimes(1);
        expect(processOrderMock).not.toHaveBeenCalled();
    });

    test('the totals come from the shipping check, not from the click: tokenize and processOrder get Bold\'s totals', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.resolve());
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, ['totals'])}};
        getState.mockReturnValue(state);
        const boldTotals: ITotals = {totalSubtotal: 5000, totalFees:0, totalTaxes:700, totalAdditionalFees:0, totalOrder:5700, totalPaid:0, totalDiscounts:0, totalAmountDue:5700};
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: boldTotals}));

        await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

        expect(tokenize).toHaveBeenCalledWith({totals: expect.objectContaining({order_total: 5700, order_balance: 5700, taxes_total: 700})});
        expect(processOrderMock.mock.calls[0][1]).toBe(boldTotals);
    });

    test('a zero balance from the shipping check goes straight to processOrder with those totals', async () => {
        getState.mockReturnValue(stateMock);
        const clickTotals: ITotals = {...dueTotals};
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: paidTotals}));

        await callEpsProcessOrder(historyMock, clickTotals, lifeFields)(dispatch, getState);

        expect(processOrderMock.mock.calls[0][1]).toBe(paidTotals);
    });

    test('SCA second pass: always tokenizes again with the first pass totals, even when the refreshed payments cover the total', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.resolve());
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, ['totals', 'client_secret_token'])}};
        getState.mockReturnValue(state);
        const firstPass: ITotals = {...dueTotals, totalOrder: 3499, totalAmountDue: 3499};
        // the first tokenize put the payment on Bold's order: nothing is due any more
        const refreshedPaid: ITotals = {...paidTotals, totalOrder: 3499, totalPaid: 3499, totalAmountDue: 0};
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: refreshedPaid}));

        await callEpsProcessOrder(historyMock, firstPass, lifeFields, undefined, 'secret')(dispatch, getState);

        expect(verifyShippingBeforePaymentMock).toHaveBeenCalledTimes(1);
        expect(tokenize).toHaveBeenCalledWith(expect.objectContaining({totals: expect.objectContaining({order_total: 3499, order_balance: 3499}), client_secret_token: 'secret'}));
    });

    test('SCA second pass: fails closed when the order total changed since the first pass', async () => {
        const tokenize = jest.fn().mockReturnValue(Promise.resolve());
        const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, ['totals', 'client_secret_token'])}};
        getState.mockReturnValue(state);
        const firstPass: ITotals = {...dueTotals, totalOrder: 3499, totalAmountDue: 3499};
        const changed: ITotals = {...paidTotals, totalOrder: 3999, totalPaid: 3499, totalAmountDue: 500};
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: changed}));

        await callEpsProcessOrder(historyMock, firstPass, lifeFields, undefined, 'secret')(dispatch, getState);

        expect(tokenize).not.toHaveBeenCalled();
        expect(processOrderMock).not.toHaveBeenCalled();
        expect(actionShowHideOverlayContent).toHaveBeenCalledWith(false);
        expect(actionAddError).toHaveBeenCalledTimes(1);
        expect(actionAddError).toHaveBeenCalledWith(expect.objectContaining({message: SHIPPING_CHANGED_MESSAGE}));
    });

    describe('S3: the lock holds until the card step has settled', () => {
        // the lock is module state: every tokenize still waiting at the end of a test is settled so it can't leak into the next
        const settleLater: Array<() => void> = [];
        afterEach(async () => {
            settleLater.splice(0).forEach(settle => settle());
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        const startWithPendingTokenize = async () => {
            let resolveTokenize: () => void = () => undefined;
            let rejectTokenize: (e: Error) => void = () => undefined;
            const tokenize = jest.fn().mockImplementation(() => new Promise<void>((resolve, reject) => {
                resolveTokenize = resolve;
                rejectTokenize = reject;
                settleLater.push(resolve);
            }));
            const state = {...stateMock, appSetting: {...stateMock.appSetting, epsBoldPayment: epsWith(tokenize, ['totals'])}};
            getState.mockReturnValue(state);
            dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: {...dueTotals, totalOrder: 2999}}));
            await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);
            expect(tokenize).toHaveBeenCalledTimes(1);
            return {tokenize, resolveTokenize: () => resolveTokenize(), rejectTokenize: (e: Error) => rejectTokenize(e)};
        };

        test('Enter during tokenize does not start a second check or a second tokenize', async () => {
            const {tokenize, resolveTokenize} = await startWithPendingTokenize();

            await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

            expect(tokenize).toHaveBeenCalledTimes(1);
            expect(dispatch.mock.calls.filter(call => call[0] === verifyThunk)).toHaveLength(1);

            resolveTokenize();
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(processOrderMock).toHaveBeenCalledTimes(1);
        });

        test('once tokenize has resolved the lock is free for the next pass', async () => {
            const {tokenize, resolveTokenize} = await startWithPendingTokenize();
            resolveTokenize();
            await new Promise(resolve => setTimeout(resolve, 0));

            await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

            expect(tokenize).toHaveBeenCalledTimes(2);
        });

        test('a failed tokenize frees the lock so the shopper can try again', async () => {
            const {tokenize, rejectTokenize} = await startWithPendingTokenize();
            rejectTokenize(new Error('declined'));
            await new Promise(resolve => setTimeout(resolve, 0));

            await callEpsProcessOrder(historyMock, dueTotals, lifeFields)(dispatch, getState);

            expect(tokenize).toHaveBeenCalledTimes(2);
        });
    });

    test('I1: a second click or Enter while the addresses and shipping are being checked does nothing', async () => {
        getState.mockReturnValue(stateMock);
        let release: (value: {ok: boolean, totals: ITotals}) => void = () => undefined;
        dispatch.mockImplementation((action) => {
            if (action === validateAddressesBeforeOrder) {
                return Promise.resolve({ok: true, revalidated: false});
            }
            if (action === verifyThunk) {
                return new Promise(resolve => { release = resolve; });
            }
            return Promise.resolve(undefined);
        });

        const first = callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState);
        await new Promise(resolve => setTimeout(resolve, 0));
        // the lock still holds while the shipping check runs
        await callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState);
        expect(dispatch.mock.calls.filter(call => call[0] === verifyThunk)).toHaveLength(1);
        expect(dispatch.mock.calls.filter(call => call[0] === validateAddressesBeforeOrder)).toHaveLength(1);

        release({ok: true, totals: paidTotals});
        await first;
        expect(processOrderMock).toHaveBeenCalledTimes(1);

        // and the next order attempt is not blocked once the checks have finished
        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: paidTotals}));
        await callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState);
        expect(processOrderMock).toHaveBeenCalledTimes(2);
    });

    test('the in-flight flag is released when the check throws', async () => {
        getState.mockReturnValue({...stateMock, overlay: {...stateMock.overlay, shown: true, inverted: true}});
        dispatch.mockImplementation((action) => action === validateAddressesBeforeOrder ? Promise.reject(new Error('boom')) : Promise.resolve(undefined));

        await expect(callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState)).rejects.toThrow('boom');
        // N2: the processing overlay does not stay up
        expect(actionShowHideOverlayContent).toHaveBeenCalledWith(false);

        dispatch.mockImplementation(dispatchWith({ok: true, revalidated: false}, {ok: true, totals: paidTotals}));
        await callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
    });

    test('I7: when the guard throws after a fatal error screen was shown, that screen stays', async () => {
        getState.mockReturnValue({...stateMock, overlay: {...stateMock.overlay, shown: true, inverted: false, header: 'Looks like something went wrong'}});
        dispatch.mockImplementation((action) => action === validateAddressesBeforeOrder ? Promise.reject(new Error('FatalError')) : Promise.resolve(undefined));

        await expect(callEpsProcessOrder(historyMock, paidTotals, lifeFields)(dispatch, getState)).rejects.toThrow('FatalError');

        expect(actionShowHideOverlayContent).not.toHaveBeenCalled();
        expect(processOrderMock).not.toHaveBeenCalled();
    });

});
