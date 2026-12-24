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
    IApiReturnObject,
    IShippingLine,
    setTaxes,
} from '@boldcommerce/checkout-frontend-library';
import {stateMock} from 'src/mocks';
import {actionAddError} from 'src/action';
import {IOrderInitialization} from 'src/types';
import {
    getShippingFromLib,
    isShippingLineChangeInFlight,
    SHIPPING_CHECK_DEADLINE_MS,
    SHIPPING_CHECK_TIMEOUT_MS,
    SHIPPING_NOT_READY_MESSAGE,
    verifyShippingBeforePayment,
} from 'src/library';

jest.mock('@boldcommerce/checkout-frontend-library/lib/order');
jest.mock('@boldcommerce/checkout-frontend-library/lib/shipping');
jest.mock('@boldcommerce/checkout-frontend-library/lib/taxes');
jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('src/library/applicationState');
jest.mock('src/library/postShippingLines');
jest.mock('src/action');

const getRefreshedApplicationStateMock = mocked(getRefreshedApplicationState, true);
const getShippingMock = mocked(getShipping, true);
const getShippingLinesMock = mocked(getShippingLines, true);
const changeShippingLineMock = mocked(changeShippingLine, true);
const setTaxesMock = mocked(setTaxes, true);
const estimateTaxesMock = mocked(estimateTaxes, true);
const getOrderInitialDataMock = mocked(getOrderInitialData, true);
const getShippingAddressMock = mocked(getShippingAddress, true);
const isShippingLineChangeInFlightMock = mocked(isShippingLineChangeInFlight, true);
const actionAddErrorMock = mocked(actionAddError, true);
const getShippingFromLibMock = mocked(getShippingFromLib, true);

const lineA: IShippingLine = {id: 'line-a', description: 'A', amount: 500, code: 'a'};
const lineB: IShippingLine = {id: 'line-b', description: 'B', amount: 900, code: 'b'};
const success: IApiReturnObject = {...baseReturnObject, success: true};
const failure: IApiReturnObject = {...baseReturnObject, success: false};

describe('verifyShippingBeforePayment', () => {
    let state: IOrderInitialization;
    const getState = () => state;
    // what Bold holds after the next read, copied into the store by the mocked getShippingFromLib thunk
    let boldSelected: Partial<IShippingLine>;
    let boldAvailable: Array<IShippingLine>;
    const dispatch = jest.fn();

    const makeState = (selected: Partial<IShippingLine>, available: Array<IShippingLine>, requiresShipping = true): IOrderInitialization => ({
        ...stateMock,
        appSetting: {...stateMock.appSetting, epsBoldPayment: null},
        isLoading: {...stateMock.isLoading},
        data: {
            ...stateMock.data,
            initial_data: {...stateMock.data.initial_data, requires_shipping: requiresShipping},
            application_state: {
                ...stateMock.data.application_state,
                order_total: 3000,
                payments: [],
                taxes: [],
                line_items: [],
                discounts: [],
                shipping: {...stateMock.data.application_state.shipping, selected_shipping: selected as IShippingLine, available_shipping_lines: available},
            },
        },
    });

    // what the store holds after the thunk that copies Bold's shipping into it: the page's own flags are left alone
    const copyBoldShipping = (requiresShipping = true) => {
        const {appSetting, isLoading} = state;
        state = {...makeState(boldSelected, boldAvailable, requiresShipping), appSetting, isLoading};
    };

    beforeEach(() => {
        jest.resetAllMocks();
        boldSelected = lineA;
        boldAvailable = [lineA, lineB];
        state = makeState(lineA, [lineA, lineB]);
        isShippingLineChangeInFlightMock.mockReturnValue(false);
        getRefreshedApplicationStateMock.mockResolvedValue(success);
        getOrderInitialDataMock.mockReturnValue({general_settings: {checkout_process: {rsa_enabled: false}}} as never);
        getShippingAddressMock.mockReturnValue({} as never);
        setTaxesMock.mockResolvedValue(success);
        estimateTaxesMock.mockResolvedValue(success);
        actionAddErrorMock.mockImplementation(((error: unknown) => ({type: 'add-error', error})) as never);
        dispatch.mockImplementation(async (action) => {
            if (action === getShippingFromLibMock) {
                copyBoldShipping();
            }
            return undefined;
        });
    });

    const run = (options = {}) => verifyShippingBeforePayment(options)(dispatch, getState);
    const shownError = () => actionAddErrorMock.mock.calls.map(call => call[0]);

    test('passes when Bold holds a selected line that it offers, and returns the totals it read', async () => {
        const result = await run();

        expect(result.ok).toBe(true);
        expect(result.totals?.totalOrder).toBe(3000);
        expect(getRefreshedApplicationStateMock).toHaveBeenCalledTimes(1);
        expect(shownError()).toHaveLength(0);
    });

    test('reads Bold again, and the totals are the ones Bold now holds', async () => {
        // the page still shows an older line and total; Bold has the newer ones
        state = makeState(lineA, [lineA, lineB]);
        boldSelected = lineB;
        dispatch.mockImplementation(async (action) => {
            if (action === getShippingFromLibMock) {
                copyBoldShipping();
                state.data.application_state.order_total = 3400;
            }
            return undefined;
        });

        const result = await run();

        expect(result.ok).toBe(true);
        expect(result.totals?.totalOrder).toBe(3400);
        expect(state.data.application_state.shipping.selected_shipping.id).toBe('line-b');
    });

    test('hands the current total to the payment SDK', async () => {
        const updateOrderTotal = jest.fn();
        state = makeState(lineA, [lineA, lineB]);
        state.appSetting = {...state.appSetting, epsBoldPayment: {updateOrderTotal} as never};

        await run();

        expect(updateOrderTotal).toHaveBeenCalledWith({order_total: 3000});
    });

    test('blocks when no line is selected on an order that ships', async () => {
        boldSelected = {id: '', description: '', amount: 0, code: ''};

        const result = await run();

        expect(result.ok).toBe(false);
        expect(shownError()).toEqual([expect.objectContaining({message: SHIPPING_NOT_READY_MESSAGE})]);
    });

    test('blocks when the selected line is not one of the offered lines', async () => {
        boldSelected = {id: 'gone', description: 'old', amount: 100, code: 'g'};

        expect((await run()).ok).toBe(false);
    });

    describe('requireOfferedAmount (wallet approval): the selected line has the amount of the offered line with its id and code', () => {
        const repriced = (amount: unknown): IShippingLine => ({...lineA, amount} as IShippingLine);
        const withAmounts = async (selectedAmount: unknown, offeredAmount: unknown, options = {requireOfferedAmount: true}) => {
            boldSelected = repriced(selectedAmount);
            boldAvailable = [repriced(offeredAmount), lineB];
            return (await run(options)).ok;
        };

        test('the same id and code at a new price blocks', async () => {
            expect(await withAmounts(2500, 4000)).toBe(false);
            expect(shownError()).toEqual([expect.objectContaining({message: SHIPPING_NOT_READY_MESSAGE})]);
        });

        test('the same amount passes', async () => {
            expect(await withAmounts(2500, 2500)).toBe(true);
        });

        test.each([
            ['numeric string against number', '2500', 2500],
            ['number against numeric string', 2500, '2500'],
            ['decimal string against number', '2500.00', 2500],
        ])('the same amount in another format passes: %s', async (_name, selectedAmount, offeredAmount) => {
            expect(await withAmounts(selectedAmount, offeredAmount)).toBe(true);
        });

        test('free against free passes', async () => {
            expect(await withAmounts(0, 0)).toBe(true);
            expect(await withAmounts('0', 0)).toBe(true);
        });

        test('a line that became free blocks', async () => {
            expect(await withAmounts(2500, 0)).toBe(false);
        });

        test('a line that is no longer free blocks', async () => {
            expect(await withAmounts(0, 2500)).toBe(false);
        });

        test('an amount that is not a number never matches', async () => {
            expect(await withAmounts(undefined, undefined)).toBe(false);
            expect(await withAmounts('', 0)).toBe(false);
            expect(await withAmounts('free', 'free')).toBe(false);
        });

        test('without the option (page Complete order, card, EPG) a new price is not compared', async () => {
            expect(await withAmounts(2500, 4000, {} as never)).toBe(true);
        });
    });

    test('does not ask for a line on an order that does not ship', async () => {
        state = makeState({id: '', description: '', amount: 0, code: ''}, [], false);
        boldSelected = {id: '', description: '', amount: 0, code: ''};
        boldAvailable = [];
        dispatch.mockImplementation(async (action) => {
            if (action === getShippingFromLibMock) {
                copyBoldShipping(false);
            }
            return undefined;
        });

        const result = await run();

        expect(result.ok).toBe(true);
        expect(shownError()).toHaveLength(0);
    });

    test('blocks when Bold can not be read', async () => {
        getRefreshedApplicationStateMock.mockResolvedValue(failure);

        const result = await run();

        expect(result.ok).toBe(false);
        expect(shownError()).toHaveLength(1);
    });

    test('waits for a shipping line change that is still running, then reads Bold', async () => {
        isShippingLineChangeInFlightMock.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false);

        const result = await run();

        expect(result.ok).toBe(true);
        expect(isShippingLineChangeInFlightMock.mock.calls.length).toBeGreaterThan(2);
        expect(getRefreshedApplicationStateMock).toHaveBeenCalledTimes(1);
    });

    test('waits while the shipping loaders are on (default line, debounced courier change)', async () => {
        state.isLoading.shippingPageButton = true;
        const release = setTimeout(() => {
            state.isLoading.shippingPageButton = false;
        }, 250);

        const result = await run();
        clearTimeout(release);

        expect(result.ok).toBe(true);
        expect(getRefreshedApplicationStateMock).toHaveBeenCalledTimes(1);
    });

    test('fails closed with an error when the change is still running after the timeout', async () => {
        state.isLoading.shippingLines = true;
        const now = jest.spyOn(Date, 'now');
        now.mockReturnValueOnce(0).mockReturnValue(SHIPPING_CHECK_TIMEOUT_MS + 1);

        const result = await run();
        now.mockRestore();

        expect(result.ok).toBe(false);
        expect(getRefreshedApplicationStateMock).not.toHaveBeenCalled();
        expect(shownError()).toEqual([expect.objectContaining({message: SHIPPING_NOT_READY_MESSAGE})]);
    });

    test('blocks when the shopper starts a change while Bold is being read', async () => {
        getRefreshedApplicationStateMock.mockImplementation(async () => {
            state.isLoading.shippingPageButton = true;
            return success;
        });

        const result = await run();

        expect(result.ok).toBe(false);
    });

    describe('the payment SDK total', () => {
        test('is sent by the check itself by default', async () => {
            const updateOrderTotal = jest.fn();
            state = {...state, appSetting: {...state.appSetting, epsBoldPayment: {updateOrderTotal} as never}};
            const result = await run();
            expect(result.ok).toBe(true);
            expect(updateOrderTotal).toHaveBeenCalledWith({order_total: 3000});
        });

        test('with holdSdkUpdate it is only sent when the caller asks', async () => {
            const updateOrderTotal = jest.fn();
            state = {...state, appSetting: {...state.appSetting, epsBoldPayment: {updateOrderTotal} as never}};
            const result = await run({holdSdkUpdate: true});
            expect(updateOrderTotal).not.toHaveBeenCalled();
            result.sendTotalToPaymentSdk?.();
            expect(updateOrderTotal).toHaveBeenCalledWith({order_total: 3000});
        });
    });

    describe('the check never changes the order', () => {
        beforeEach(() => {
            boldSelected = {id: '', description: '', amount: 0, code: ''};
            state = makeState(boldSelected, [lineA, lineB]);
        });

        test('blocks when Bold has no selected line, and posts no line or taxes', async () => {
            const result = await run();

            expect(result.ok).toBe(false);
            expect(changeShippingLineMock).not.toHaveBeenCalled();
            expect(setTaxesMock).not.toHaveBeenCalled();
            expect(estimateTaxesMock).not.toHaveBeenCalled();
        });
    });

    describe('overall deadline', () => {
        test('fails when a call to Bold never answers', async () => {
            jest.useFakeTimers('modern');
            try {
                getRefreshedApplicationStateMock.mockReturnValue(new Promise(() => undefined));
                const pending = run();
                jest.advanceTimersByTime(SHIPPING_CHECK_DEADLINE_MS);
                const result = await pending;
                expect(result.ok).toBe(false);
                expect(shownError()).toHaveLength(1);
            } finally {
                jest.useRealTimers();
            }
        });

        test('when the read comes back after the deadline, nothing more is dispatched or sent to the payment SDK', async () => {
            jest.useFakeTimers('modern');
            try {
                const updateOrderTotal = jest.fn();
                state = {...state, appSetting: {...state.appSetting, epsBoldPayment: {updateOrderTotal} as never}};
                let release: (value: typeof success) => void = () => undefined;
                getRefreshedApplicationStateMock.mockReturnValue(new Promise(resolve => { release = resolve; }));
                const pending = run();
                jest.advanceTimersByTime(SHIPPING_CHECK_DEADLINE_MS);
                expect((await pending).ok).toBe(false);
                const dispatched = dispatch.mock.calls.length;

                release(success);
                await Promise.resolve();
                await Promise.resolve();

                expect(dispatch.mock.calls.length).toBe(dispatched);
                expect(dispatch).not.toHaveBeenCalledWith(getShippingFromLibMock);
                expect(updateOrderTotal).not.toHaveBeenCalled();
                expect(shownError()).toHaveLength(1);
            } finally {
                jest.useRealTimers();
            }
        });
    });
});

describe('verifyShippingBeforePayment: the selected line is compared by id and code', () => {
    const dispatch = jest.fn();
    const offeredLines = [{...lineA, code: 'COURIER-FLAT-FEE'}, {...lineB, code: 'PICKUP'}];
    const stateFor = (selected: IShippingLine): IOrderInitialization => ({
        ...stateMock,
        appSetting: {...stateMock.appSetting, epsBoldPayment: null},
        isLoading: {...stateMock.isLoading},
        data: {
            ...stateMock.data,
            initial_data: {...stateMock.data.initial_data, requires_shipping: true},
            application_state: {
                ...stateMock.data.application_state,
                payments: [], taxes: [], line_items: [], discounts: [],
                shipping: {...stateMock.data.application_state.shipping, selected_shipping: selected, available_shipping_lines: offeredLines},
            },
        },
    });

    beforeEach(() => {
        jest.resetAllMocks();
        isShippingLineChangeInFlightMock.mockReturnValue(false);
        getRefreshedApplicationStateMock.mockResolvedValue(success);
        actionAddErrorMock.mockImplementation(((error: unknown) => ({type: 'add-error', error})) as never);
        dispatch.mockResolvedValue(undefined);
    });

    test('passes when id and code both match an offered line', async () => {
        const state = stateFor(offeredLines[1]);
        expect((await verifyShippingBeforePayment()(dispatch, () => state)).ok).toBe(true);
    });

    test('blocks when the id is offered but the code is not that line\'s code', async () => {
        const state = stateFor({...offeredLines[0], code: 'PICKUP'});
        const result = await verifyShippingBeforePayment()(dispatch, () => state);
        expect(result.ok).toBe(false);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(1);
    });
});
