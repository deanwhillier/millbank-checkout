import React from 'react';
import {Provider} from 'react-redux';
import {applyMiddleware, createStore, Store} from 'redux';
import thunkMiddleware from 'redux-thunk';
import {act, renderHook} from '@testing-library/react-hooks';
import {baseReturnObject, batchRequest, changeShippingLineWithCode, getBillingAddress, getShipping, getShippingAddress, validateAddress} from '@boldcommerce/checkout-frontend-library';
import {mocked} from 'jest-mock';
import RootReducer from 'src/reducer/rootReducer';
import {stateMock} from 'src/mocks';
import {Constants} from 'src/constants';
import {actionAddError, actionSetAppStateValid, actionSetLoader, actionUpdateShippingAddressField} from 'src/action';
import {useGetBatchShippingLines} from 'src/hooks';
import {postShippingLines, validateAddressesBeforeOrder, validateBatchResponse} from 'src/library';
import {clearAddressAttempted, clearAddressPosted, wasAddressAttempted} from 'src/utils';

jest.mock('src/utils/getTerm');
jest.mock('src/library/validateBatchResponse');
jest.mock('src/library/applicationState', () => ({
    ...jest.requireActual('src/library/applicationState'),
    getSummaryStateFromLib: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@boldcommerce/checkout-frontend-library', () => ({
    ...jest.requireActual('@boldcommerce/checkout-frontend-library'),
    getShippingAddress: jest.fn(),
    getBillingAddress: jest.fn(),
    validateAddress: jest.fn(),
    batchRequest: jest.fn(),
    getShipping: jest.fn(),
    changeShippingLineWithCode: jest.fn(),
}));

const getShippingAddressMock = mocked(getShippingAddress, true);
const getBillingAddressMock = mocked(getBillingAddress, true);
const validateAddressMock = mocked(validateAddress, true);
const batchRequestMock = mocked(batchRequest, true);
const validateBatchResponseMock = mocked(validateBatchResponse, true);
const getShippingMock = mocked(getShipping, true);
const changeShippingLineWithCodeMock = mocked(changeShippingLineWithCode, true);

/*
 * Real store, real reducers, real validateAddressFunction / batchRequestOnePage and the real shipping lines hook:
 * only Bold's HTTP calls are mocked, so the flag flip that starts the post is NOT faked.
 */
describe('validateAddressesBeforeOrder (real store, post driven by the shipping lines hook)', () => {
    const addressA = {first_name: 'A', last_name: 'B', address_line_1: '1 Old St', address_line_2: '', city: 'Town', country: 'United States', country_code: 'US', province: 'New York', province_code: 'NY', postal_code: '10001', phone_number: '5555550100', business_name: 'Company'};
    const addressB = {...addressA, address_line_1: '2 New St'};
    let libraryShipping: object;
    let libraryBilling: object;
    let store: Store;
    let normalizePostal: string | null = null;

    const makeStore = (shipping: object, flags = true, shippingState?: object) => {
        const state = {
            ...stateMock,
            errors: [],
            appSetting: {...stateMock.appSetting, isOnePageTheme: true, billingType: Constants.SHIPPING_SAME},
            isValid: {...stateMock.isValid, batchPostShippingAddress: flags, batchPostBillingAddress: flags},
            data: {
                ...stateMock.data,
                initial_data: {...stateMock.data.initial_data, requires_shipping: true, general_settings: {...stateMock.data.initial_data.general_settings, checkout_process: {...stateMock.data.initial_data.general_settings.checkout_process, tax_shipping: false}}},
                application_state: {...stateMock.data.application_state, addresses: {shipping, billing: shipping}, ...(shippingState ? {shipping: {...stateMock.data.application_state.shipping, ...shippingState}} : {})},
            },
        };
        return createStore(RootReducer, state as never, applyMiddleware(thunkMiddleware));
    };
    const mountHook = () => {
        const wrapper = ({children}: {children?: React.ReactNode}) => <Provider store={store}>{children}</Provider>;
        return renderHook(() => useGetBatchShippingLines(), {wrapper});
    };
    // the shopper's earlier good post left both flags true; then they edit the street without leaving the field
    const afterEarlierPostEditStreet = async () => {
        await act(async () => {
            store.dispatch(actionSetAppStateValid('batchPostShippingAddress', true));
            store.dispatch(actionSetAppStateValid('batchPostBillingAddress', true));
        });
        await act(async () => {
            store.dispatch(actionUpdateShippingAddressField('address_line_1', '2 New St'));
        });
        batchRequestMock.mockClear();
    };
    const runGuard = async () => {
        let result: {ok: boolean, revalidated: boolean} | undefined;
        await act(async () => {
            result = await store.dispatch(validateAddressesBeforeOrder as never) as never;
        });
        return result;
    };
    const hasErrors = () => (store.getState().errors as Array<unknown>).length > 0;

    beforeEach(() => {
        jest.resetAllMocks();
        clearAddressAttempted();
        clearAddressPosted();
        libraryShipping = {...addressA};
        libraryBilling = {...addressA};
        getShippingAddressMock.mockImplementation(() => libraryShipping as never);
        getBillingAddressMock.mockImplementation(() => libraryBilling as never);
        validateAddressMock.mockResolvedValue({...baseReturnObject, success: true});
        normalizePostal = null;
        batchRequestMock.mockImplementation(async (requests) => {
            requests.forEach(request => {
                // Bold answers with its own copy of the address, which it may normalize
                const stored = {...(request.payload as object), ...(normalizePostal ? {postal_code: normalizePostal} : {})};
                if (request.apiType === 'setShippingAddress') {
                    libraryShipping = stored;
                }
                if (request.apiType === 'setBillingAddress') {
                    libraryBilling = stored;
                }
            });
            const endpoints: {[key: string]: string} = {setShippingAddress: '/addresses/shipping', setBillingAddress: '/addresses/billing', getShippingLines: '/shipping_lines'};
            return {...baseReturnObject, success: true, response: {data: requests.map(request => ({endpoint: endpoints[request.apiType] ?? '/other', status_code: 200, method: 'POST'}))}} as never;
        });
        // stands in for handleBatchSuccess('/shipping_lines'), which is what clears the shipping lines loader
        validateBatchResponseMock.mockImplementation(async (dispatch) => {
            dispatch(actionSetLoader('shippingLines', false));
        });
    });

    test('H1: an address edited after an earlier good post is posted before the order goes on, flags already true', async () => {
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();

        const result = await runGuard();

        expect(validateAddressMock).toHaveBeenCalledTimes(1);
        expect(batchRequestMock).toHaveBeenCalledTimes(1);
        const posted = batchRequestMock.mock.calls[0][0].find(request => request.apiType === 'setShippingAddress');
        expect((posted?.payload as {address_line_1: string}).address_line_1).toBe('2 New St');
        expect(result).toStrictEqual({ok: true, revalidated: true});
        expect(hasErrors()).toBe(false);
    });

    test('passes straight through, with no calls, when Bold already holds the address', async () => {
        libraryShipping = {...addressB};
        libraryBilling = {...addressB};
        store = makeStore(addressB, false);
        mountHook();

        expect(await runGuard()).toStrictEqual({ok: true, revalidated: false});
        expect(validateAddressMock).not.toHaveBeenCalled();
        expect(batchRequestMock).not.toHaveBeenCalled();
    });

    test('fails closed with a flash on a transient validate_address failure (503), and lets the next blur retry', async () => {
        validateAddressMock.mockResolvedValue({...baseReturnObject, success: false, error: {status: 503, message: '', name: '', body: undefined, statusText: undefined, metaData: undefined}} as never);
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();

        const result = await runGuard();

        expect(result?.ok).toBe(false);
        expect(batchRequestMock).not.toHaveBeenCalled();
        expect(hasErrors()).toBe(true);
        expect(wasAddressAttempted(Constants.SHIPPING, addressB)).toBe(false);
    });

    test('fails closed when validate_address fails with no error shown (adds the default flash)', async () => {
        validateAddressMock.mockResolvedValue({...baseReturnObject, success: false, error: null} as never);
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();

        const result = await runGuard();

        expect(result?.ok).toBe(false);
        expect(batchRequestMock).not.toHaveBeenCalled();
        expect(hasErrors()).toBe(true);
    });

    test('fails closed on a 422 address error, leaving the error for the street field', async () => {
        validateAddressMock.mockResolvedValue({
            ...baseReturnObject,
            success: false,
            response: {errors: [{field: 'address', error_message: 'We couldn\'t find this street address.'}]},
            error: {status: 422, message: '', name: '', body: undefined, statusText: undefined, metaData: undefined},
        } as never);
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();

        const result = await runGuard();

        expect(result?.ok).toBe(false);
        expect(batchRequestMock).not.toHaveBeenCalled();
        expect(store.getState().errors).toEqual([expect.objectContaining({field: 'address', address_type: Constants.SHIPPING, message: 'We couldn\'t find this street address.'})]);
    });

    test('fails closed when the post fails (error shown by the batch handler)', async () => {
        validateBatchResponseMock.mockImplementation(async (dispatch) => {
            dispatch(actionAddError({message: 'Service unavailable', type: 'api', field: '', severity: 'critical', sub_type: '', address_type: ''}));
        });
        batchRequestMock.mockResolvedValue({...baseReturnObject, success: false, response: {data: []}} as never);
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();

        const result = await runGuard();

        expect(result?.ok).toBe(false);
        expect(batchRequestMock).toHaveBeenCalledTimes(1);
    });

    test('fails closed with a flash when Bold still does not hold the address after the timeout', async () => {
        batchRequestMock.mockImplementation(async () => ({...baseReturnObject, success: true, response: {data: []}}));
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();
        const nowSpy = jest.spyOn(Date, 'now');
        nowSpy.mockReturnValueOnce(0).mockReturnValue(60000);

        const result = await runGuard();
        nowSpy.mockRestore();

        expect(result?.ok).toBe(false);
        expect(hasErrors()).toBe(true);
    });

    test('M1: marks the address before validating, so a blur trigger right after cannot validate it again', async () => {
        store = makeStore(addressA, false);
        mountHook();
        await afterEarlierPostEditStreet();
        validateAddressMock.mockImplementation(async () => {
            expect(wasAddressAttempted(Constants.SHIPPING, addressB)).toBe(true);
            return {...baseReturnObject, success: true};
        });

        await runGuard();

        expect(validateAddressMock).toHaveBeenCalledTimes(1);
    });

    test('N1: waits for the default shipping line change (change call, taxes, summary) that the batch response starts', async () => {
        let lineChangeDone = false;
        // Bold's selected line is still the old one; the batch brought new lines and the default line differs
        getShippingMock.mockReturnValue({selected_shipping: {id: 'old', code: 'old', amount: 100}} as never);
        changeShippingLineWithCodeMock.mockImplementation(() => new Promise(resolve => {
            setTimeout(() => {
                lineChangeDone = true;
                // Bold has taken the line: the library holds it now
                getShippingMock.mockReturnValue({selected_shipping: {id: 'new', code: 'new', amount: 250}} as never);
                resolve({...baseReturnObject, success: true});
            }, 400);
        }));
        // stands in for handleBatchSuccess('/shipping_lines'): setDefaultShippingLine posts the line un-awaited, then the loader is cleared
        validateBatchResponseMock.mockImplementation(async (dispatch) => {
            dispatch(postShippingLines);
            dispatch(actionSetLoader('shippingLines', false));
        });
        store = makeStore(addressA, false, {selected_shipping: {id: 'new', code: 'new', amount: 250}});
        mountHook();
        await afterEarlierPostEditStreet();

        const result = await runGuard();

        expect(changeShippingLineWithCodeMock).toHaveBeenCalledTimes(1);
        expect(lineChangeDone).toBe(true);
        expect(result).toStrictEqual({ok: true, revalidated: true});
    });

    describe('I4: Bold normalizes the stored address after the post', () => {
        test('the guard settles without waiting out the timeout, and a second Complete order does not revalidate', async () => {
            normalizePostal = 'ny 10001';
            store = makeStore(addressA, false);
            mountHook();
            await afterEarlierPostEditStreet();
            const started = Date.now();

            const result = await runGuard();

            expect(result).toStrictEqual({ok: true, revalidated: true});
            expect(Date.now() - started).toBeLessThan(5000);
            expect((libraryShipping as {postal_code: string}).postal_code).toBe('ny 10001');
            expect(validateAddressMock).toHaveBeenCalledTimes(1);

            // the redux address still differs from Bold's copy, but is what Bold accepted: nothing pending
            expect(await runGuard()).toStrictEqual({ok: true, revalidated: false});
            expect(validateAddressMock).toHaveBeenCalledTimes(1);
            expect(batchRequestMock).toHaveBeenCalledTimes(1);
        });

        test('an address Bold no longer holds as it was is pending again (its copy changed since)', async () => {
            normalizePostal = 'ny 10001';
            store = makeStore(addressA, false);
            mountHook();
            await afterEarlierPostEditStreet();
            await runGuard();

            libraryShipping = {...addressA, address_line_1: 'changed elsewhere'};

            const nowSpy = jest.spyOn(Date, 'now');
            nowSpy.mockReturnValueOnce(0).mockReturnValue(60000);
            const result = await runGuard();
            nowSpy.mockRestore();

            // it revalidated (the posted memory no longer applies)
            expect(result?.revalidated).toBe(true);
            expect(validateAddressMock).toHaveBeenCalledTimes(2);
        });
    });
});
