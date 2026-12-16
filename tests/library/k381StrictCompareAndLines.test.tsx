import React from 'react';
import {Provider} from 'react-redux';
import {applyMiddleware, createStore, Store} from 'redux';
import thunkMiddleware from 'redux-thunk';
import {act, renderHook} from '@testing-library/react-hooks';
import {baseReturnObject, batchRequest, changeShippingLineWithCode, getBillingAddress, getShipping, getShippingAddress, getRefreshedApplicationState, getShippingLines, setTaxes, validateAddress} from '@boldcommerce/checkout-frontend-library';
import {mocked} from 'jest-mock';
import RootReducer from 'src/reducer/rootReducer';
import {stateMock} from 'src/mocks';
import {Constants} from 'src/constants';
import {actionAddError, actionSetAppStateValid, actionSetLoader, actionUpdateShippingAddressField} from 'src/action';
import {useGetBatchShippingLines} from 'src/hooks';
import {setHook, executeHooks} from 'src/utils/standaloneHooks';
import {hydrateOrder} from 'src/eps/hydrateOrder';
import {verifyShippingBeforePayment} from 'src/library/verifyShippingBeforePayment';
import {shippingLines, SHIPPING_LINES_REFRESH_MAX_ATTEMPTS, validateAddressOnTrigger, validateAddressesBeforeOrder, validateBatchResponse} from 'src/library';
import {clearAddressAttempted, clearAddressPosted, clearShippingLinesFetched, countShippingLinesRefreshAttempt, markShippingLinesFetched, isSameAddress, compareAddresses} from 'src/utils';

jest.mock('src/utils/getTerm');
jest.mock('src/library/validateBatchResponse');
jest.mock('src/library/applicationState', () => ({
    ...jest.requireActual('src/library/applicationState'),
    getSummaryStateFromLib: jest.fn().mockResolvedValue(undefined),
    getShippingFromLib: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@boldcommerce/checkout-frontend-library', () => ({
    ...jest.requireActual('@boldcommerce/checkout-frontend-library'),
    getShippingAddress: jest.fn(),
    getBillingAddress: jest.fn(),
    validateAddress: jest.fn(),
    batchRequest: jest.fn(),
    getShipping: jest.fn(),
    changeShippingLineWithCode: jest.fn(),
    getShippingLines: jest.fn(),
    setTaxes: jest.fn(),
    getRefreshedApplicationState: jest.fn(),
}));

const getShippingAddressMock = mocked(getShippingAddress, true);
const getBillingAddressMock = mocked(getBillingAddress, true);
const validateAddressMock = mocked(validateAddress, true);
const batchRequestMock = mocked(batchRequest, true);
const validateBatchResponseMock = mocked(validateBatchResponse, true);
const getShippingMock = mocked(getShipping, true);
const changeShippingLineWithCodeMock = mocked(changeShippingLineWithCode, true);

const getShippingLinesMock = mocked(getShippingLines, true);
const setTaxesMock = mocked(setTaxes, true);

describe('isSameAddress (strict) versus compareAddresses (display)', () => {
    const base = {first_name: 'A', last_name: 'B', address_line_1: '12 Pine Rd', address_line_2: '', city: 'Town', country: 'United States', country_code: 'US', province: 'New York', province_code: 'NY', postal_code: '10001', phone_number: '', business_name: ''};
    const withLine1 = (address_line_1: string) => ({...base, address_line_1});

    test.each([
        ['pine / pike', '12 Pine Rd', '12 Pike Rd'],
        ['pl / pines', '12 Elm Pl', '12 Elm Pines'],
        ['place / pines', '12 Elm Place', '12 Elm Pines'],
        ['walk / vista', '12 Elm Walk', '12 Elm Vista'],
        ['well / way', '12 Elm Well', '12 Elm Way'],
        ['burg / brook', '12 Elm Burg', '12 Elm Brook'],
        ['abbreviation', '12 Main St', '12 Main Street'],
        ['trailing dot', '12 Main St.', '12 Main St'],
    ])('%s: compareAddresses calls them equal, isSameAddress does not', (_name, a, b) => {
        expect(compareAddresses(withLine1(a), withLine1(b))).toBe(true);
        expect(isSameAddress(withLine1(a), withLine1(b))).toBe(false);
    });

    test('letter case, edge spaces, the id and empty values do not count', () => {
        expect(isSameAddress({...base, id: 'x'} as never, {...base, address_line_1: ' 12 PINE RD ', address_line_2: undefined, phone_number: null} as never)).toBe(true);
    });

    test('any other difference counts', () => {
        expect(isSameAddress(base, {...base, postal_code: '10002'})).toBe(false);
        expect(isSameAddress(base, {...base, address_line_2: 'Unit 2'})).toBe(false);
        expect(isSameAddress(base, undefined)).toBe(false);
        expect(isSameAddress(undefined, null)).toBe(true);
    });
});

const GATE_WAIT_MS = 350;
const SETTLE_AT_ONCE_MS = 1000;
const EXTRA_BLURS = 2;
const SERVER_ERROR_STATUS = 500;
const UNAUTHORIZED_STATUS = 401;
const SERVER_ERROR_RESPONSE = {...baseReturnObject, success: false, error: {status: SERVER_ERROR_STATUS, message: 'Server error'}};

describe('K-381 (real store, real trigger, real guard and shipping lines hook; Bold HTTP mocked)', () => {
    const base = {first_name: 'A', last_name: 'B', address_line_1: '12 Pine Rd', address_line_2: '', city: 'Town', country: 'United States', country_code: 'US', province: 'New York', province_code: 'NY', postal_code: '10001', phone_number: '5555550100', business_name: 'Co'};
    const line = {id: 'l1', code: 'LOCAL-FREE', description: 'Free', amount: 0, tax_rate: 0};
    let libShip: object; let libBill: object; let store: Store; let linesStatus: number; let normalizePostal: string | null;
    const mount = () => { const wrapper = ({children}: {children?: React.ReactNode}) => <Provider store={store}>{children}</Provider>; return renderHook(() => useGetBatchShippingLines(), {wrapper}); };
    const kinds = () => batchRequestMock.mock.calls.map(c => c[0].map(r => r.apiType).join(','));
    const blur = async () => { await act(async () => { await store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never); }); };
    const edit = async (field: string, value: string) => { await act(async () => { store.dispatch(actionUpdateShippingAddressField(field, value)); }); };
    const guard = async () => { let r: unknown; await act(async () => { r = await store.dispatch(validateAddressesBeforeOrder as never); }); return r as {ok: boolean, revalidated: boolean}; };
    const loading = () => (store.getState() as {isLoading: {shippingLines: boolean}}).isLoading.shippingLines;

    beforeEach(() => {
        jest.resetAllMocks(); clearAddressAttempted(); clearAddressPosted(); clearShippingLinesFetched();
        linesStatus = 200; normalizePostal = null; libShip = {}; libBill = {};
        getShippingAddressMock.mockImplementation(() => libShip as never);
        getBillingAddressMock.mockImplementation(() => libBill as never);
        getShippingMock.mockReturnValue({available_shipping_lines: [line], selected_shipping: line} as never);
        changeShippingLineWithCodeMock.mockResolvedValue({...baseReturnObject, success: true});
        validateAddressMock.mockResolvedValue({...baseReturnObject, success: true});
        getShippingLinesMock.mockResolvedValue({...baseReturnObject, success: true});
        setTaxesMock.mockResolvedValue({...baseReturnObject, success: true});
        batchRequestMock.mockImplementation(async (requests) => {
            requests.forEach(r => {
                const stored = {...(r.payload as object), ...(normalizePostal ? {postal_code: normalizePostal} : {})};
                if (r.apiType === 'setShippingAddress') { libShip = stored; }
                if (r.apiType === 'setBillingAddress') { libBill = stored; }
            });
            const ep: {[k: string]: string} = {setShippingAddress: '/addresses/shipping', setBillingAddress: '/addresses/billing', getShippingLines: '/shipping_lines'};
            return {...baseReturnObject, success: true, response: {data: requests.map(r => ({endpoint: ep[r.apiType] ?? '/other', status_code: r.apiType === 'getShippingLines' ? linesStatus : 200, method: 'POST'}))}} as never;
        });
        validateBatchResponseMock.mockImplementation(async (dispatch) => { dispatch(actionSetLoader('shippingLines', false)); });
        const state = {...stateMock, errors: [], appSetting: {...stateMock.appSetting, isOnePageTheme: true, billingType: Constants.SHIPPING_SAME},
            isValid: {...stateMock.isValid, batchPostShippingAddress: false, batchPostBillingAddress: false},
            data: {...stateMock.data, initial_data: {...stateMock.data.initial_data, requires_shipping: true}, application_state: {...stateMock.data.application_state, addresses: {shipping: base, billing: base}}}};
        store = createStore(RootReducer, state as never, applyMiddleware(thunkMiddleware));
        mount();
    });

    test('pine to pike (and the other map pairs) is validated and posted again, with the lines request', async () => {
        await blur();
        batchRequestMock.mockClear(); validateAddressMock.mockClear();
        await edit('address_line_1', '12 Pike Road'); await blur();
        expect(validateAddressMock).toHaveBeenCalledTimes(1);
        expect(kinds()).toEqual(['setShippingAddress,setBillingAddress,getShippingLines,setTaxes']);
        batchRequestMock.mockClear();
        await edit('address_line_1', '12 Pike Rd'); await edit('address_line_1', '12 Pine Road');
        await blur();
        expect(kinds().length).toBe(1);
    });

    test('Complete order posts a pine to pike edit that never blurred', async () => {
        await blur();
        batchRequestMock.mockClear();
        await edit('address_line_1', '12 Pike Rd');
        const result = await guard();
        expect(result).toStrictEqual({ok: true, revalidated: true});
        expect(kinds().length).toBe(1);
        expect(kinds()[0]).toContain('getShippingLines');
    });

    test('street replaced by a placeholder token, then restored, in the form: every change posts with the lines request', async () => {
        await blur();
        await edit('address_line_1', 'addressLine1'); await blur();
        await edit('city', 'Town2'); await blur();
        await edit('city', 'Town'); await edit('address_line_1', '12 Pine Rd'); await blur();
        expect(kinds().length).toBe(4);
        kinds().forEach(k => expect(k).toContain('getShippingLines'));
        expect((libShip as {address_line_1: string}).address_line_1).toBe('12 Pine Rd');
    });

    test('post OK but the lines request failed: the next trigger fetches the lines only, with no address post', async () => {
        linesStatus = 500;
        await blur();
        expect(kinds().length).toBe(1);
        batchRequestMock.mockClear(); validateAddressMock.mockClear();
        await blur();
        expect(batchRequestMock).not.toHaveBeenCalled();
        expect(validateAddressMock).not.toHaveBeenCalled();
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
        expect(loading()).toBe(false);
        // fresh now: no more calls
        await blur();
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
    });

    test('the retries from triggers are bounded; Complete order still tries once more', async () => {
        linesStatus = 500;
        getShippingLinesMock.mockResolvedValue({...baseReturnObject, success: false});
        await blur();
        for (let i = 0; i < SHIPPING_LINES_REFRESH_MAX_ATTEMPTS + EXTRA_BLURS; i++) {
            await blur();
        }
        expect(getShippingLinesMock).toHaveBeenCalledTimes(SHIPPING_LINES_REFRESH_MAX_ATTEMPTS);
        expect(loading()).toBe(false);
        const result = await guard();
        expect(getShippingLinesMock).toHaveBeenCalledTimes(SHIPPING_LINES_REFRESH_MAX_ATTEMPTS + 1);
        expect(result.ok).toBe(false);
        expect(loading()).toBe(false);
        expect(batchRequestMock).toHaveBeenCalledTimes(1);
    });

    test('Complete order refreshes lines that failed earlier, then goes on', async () => {
        linesStatus = 500;
        await blur();
        batchRequestMock.mockClear();
        const result = await guard();
        expect(result).toStrictEqual({ok: true, revalidated: true});
        expect(batchRequestMock).not.toHaveBeenCalled();
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
    });

    test('post in the guard whose lines request fails is refreshed in the same Complete order', async () => {
        await blur();
        batchRequestMock.mockClear();
        linesStatus = 500;
        await edit('address_line_1', '14 Maple Ave');
        const result = await guard();
        expect(result).toStrictEqual({ok: true, revalidated: true});
        expect(kinds().length).toBe(1);
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
    });

    test('a Bold normalized address still counts as held: no repost, no refresh, the guard settles at once', async () => {
        normalizePostal = '10001-0000';
        await blur();
        batchRequestMock.mockClear();
        const start = Date.now();
        const result = await guard();
        expect(result).toStrictEqual({ok: true, revalidated: false});
        expect(Date.now() - start).toBeLessThan(SETTLE_AT_ONCE_MS);
        await blur();
        expect(batchRequestMock).not.toHaveBeenCalled();
        expect(getShippingLinesMock).not.toHaveBeenCalled();
    });

    test('lines loaded with the page (no post yet) are not refreshed', async () => {
        libShip = {...base}; libBill = {...base};
        await blur();
        expect(getShippingLinesMock).not.toHaveBeenCalled();
        expect(batchRequestMock).not.toHaveBeenCalled();
    });

    test('a refresh in flight keeps the shipping loader on (the payment check waits on it) and it is off after, also when the fetch fails', async () => {
        linesStatus = 500;
        await blur();
        let release: (v: unknown) => void = () => undefined;
        getShippingLinesMock.mockImplementation(() => new Promise(resolve => { release = resolve as never; }) as never);
        let pending: Promise<void> | undefined;
        await act(async () => { pending = store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never) as unknown as Promise<void>; });
        expect(loading()).toBe(true);
        await act(async () => { release({...baseReturnObject, success: false}); await pending; });
        expect(loading()).toBe(false);
    });

    test('K-370 gate: the payment check waits while a lines refresh is in flight and goes on when it settles', async () => {
        linesStatus = 500;
        await blur();
        let release: (v: unknown) => void = () => undefined;
        getShippingLinesMock.mockImplementation(() => new Promise(resolve => { release = resolve as never; }) as never);
        const refreshedMock = mocked(getRefreshedApplicationState, true);
        refreshedMock.mockResolvedValue({...baseReturnObject, success: true} as never);
        let trigger: Promise<void> | undefined;
        let gate: Promise<unknown> | undefined;
        await act(async () => {
            trigger = store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never) as unknown as Promise<void>;
            gate = store.dispatch(verifyShippingBeforePayment() as never) as unknown as Promise<unknown>;
            await new Promise(resolve => setTimeout(resolve, GATE_WAIT_MS));
        });
        expect(refreshedMock).not.toHaveBeenCalled();
        await act(async () => { release({...baseReturnObject, success: true}); await trigger; await gate; });
        expect(refreshedMock).toHaveBeenCalled();
        expect(loading()).toBe(false);
    });

    test('wallet approval (not changed by K-381): hydrateOrder posts customer, addresses and taxes with no lines request', async () => {
        const address = {...base} as never;
        await hydrateOrder(address, address, 'A', 'B', 'a@b.c');
        const types = batchRequestMock.mock.calls[0][0].map(r => r.apiType);
        expect(types).toContain('setShippingAddress');
        expect(types).toContain('setTaxes');
        expect(types).not.toContain('getShippingLines');
    });

    test('a 5xx on the lines refresh is "not refreshed": no fatal screen, no rejection, loader off, attempts counted', async () => {
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        getShippingLinesMock.mockResolvedValue(SERVER_ERROR_RESPONSE as never);
        for (let i = 0; i < SHIPPING_LINES_REFRESH_MAX_ATTEMPTS + EXTRA_BLURS; i++) {
            await blur();
        }
        expect(getShippingLinesMock).toHaveBeenCalledTimes(SHIPPING_LINES_REFRESH_MAX_ATTEMPTS);
        expect(loading()).toBe(false);
        expect((store.getState() as {errors: Array<unknown>}).errors).toHaveLength(0);
    });

    test('a 5xx on the lines refresh at Complete order fails the order check with a message, without a fatal screen', async () => {
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        getShippingLinesMock.mockResolvedValue(SERVER_ERROR_RESPONSE as never);
        const result = await guard();
        expect(result.ok).toBe(false);
        expect(loading()).toBe(false);
    });

    test('a refresh that throws is "not refreshed" and leaves the loader off', async () => {
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        getShippingLinesMock.mockRejectedValue(new Error('network'));
        await blur();
        expect(loading()).toBe(false);
    });

    test('lines fetched while an edit waits to be posted are not marked for the edited address (email sync), so a failed post fetch is refreshed', async () => {
        await blur();
        await edit('address_line_1', '14 Maple Ave');
        await act(async () => { await store.dispatch(shippingLines(true) as never); });
        getShippingLinesMock.mockClear();
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        expect(kinds().length).toBe(2);
        await blur();
        expect(getShippingLinesMock).toHaveBeenCalledTimes(1);
    });

    test('lines fetched for the address Bold holds (email sync, no edit) count as fresh', async () => {
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        await act(async () => { await store.dispatch(shippingLines(true) as never); });
        getShippingLinesMock.mockClear();
        await blur();
        expect(getShippingLinesMock).not.toHaveBeenCalled();
    });

    test('a successful fetch starts the attempt count again', () => {
        const address = {...base};
        for (let i = 0; i < SHIPPING_LINES_REFRESH_MAX_ATTEMPTS; i++) {
            countShippingLinesRefreshAttempt(address);
        }
        expect(countShippingLinesRefreshAttempt(address)).toBe(SHIPPING_LINES_REFRESH_MAX_ATTEMPTS + 1);
        markShippingLinesFetched(address);
        expect(countShippingLinesRefreshAttempt(address)).toBe(1);
    });

    test('Complete order makes its own try when the refresh it joined fails', async () => {
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        let release: (v: unknown) => void = () => undefined;
        getShippingLinesMock.mockImplementationOnce(() => new Promise(resolve => { release = resolve as never; }) as never);
        let trigger: Promise<void> | undefined;
        let ordering: Promise<{ok: boolean}> | undefined;
        await act(async () => {
            trigger = store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never) as unknown as Promise<void>;
            ordering = guard();
            release({...baseReturnObject, success: false});
            await trigger;
            await ordering;
        });
        expect(getShippingLinesMock).toHaveBeenCalledTimes(2);
        expect((await ordering)?.ok).toBe(true);
    });

    test('Bold copy spelling the province name differently costs one post, then the address is held (no loop)', async () => {
        libShip = {...base, province: 'NY State'}; libBill = {...base, province: 'NY State'};
        await blur();
        expect(kinds().length).toBe(1);
        await blur();
        await guard();
        await blur();
        expect(kinds().length).toBe(1);
    });

    test('a 401 expired session on the lines refresh reaches the session expired page, and the refresh is "not refreshed"', async () => {
        const history = {replace: jest.fn()};
        setHook('history', () => history);
        executeHooks();
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        getShippingLinesMock.mockResolvedValue({...baseReturnObject, success: false, error: {status: UNAUTHORIZED_STATUS, message: ''}, response: {errors: [{message: 'Expired JWT'}]}} as never);
        await blur();
        expect(history.replace).toHaveBeenCalledTimes(1);
        expect(history.replace.mock.calls[0][0]).toContain(Constants.SESSION_EXPIRED_ROUTE);
        expect(loading()).toBe(false);
    });

    test('a 5xx on the lines refresh does not reach the session handling', async () => {
        const history = {replace: jest.fn()};
        setHook('history', () => history);
        executeHooks();
        linesStatus = SERVER_ERROR_STATUS;
        await blur();
        getShippingLinesMock.mockResolvedValue(SERVER_ERROR_RESPONSE as never);
        await blur();
        expect(history.replace).not.toHaveBeenCalled();
    });
});
