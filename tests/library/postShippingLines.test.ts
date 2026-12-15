import {baseReturnObject, changeShippingLineWithCode, getShipping, IShipping, IShippingLine} from '@boldcommerce/checkout-frontend-library';
import {mocked} from 'jest-mock';
import {stateMock} from 'src/mocks';
import {generateTaxes, getShippingFromLib, getSummaryStateFromLib, isShippingLineChangeInFlight, markShippingLinePickPending, postShippingLines} from 'src/library';
import {isWalletOrderTotalStale, resetWalletOrderTotal, setWalletOrderTotalShown} from 'src/eps/walletOrderTotal';
import {handleErrorIfNeeded} from 'src/utils';
import {actionSetLoaderAndDisableButton} from 'src/action';

jest.mock('@boldcommerce/checkout-frontend-library/lib/state');
jest.mock('@boldcommerce/checkout-frontend-library/lib/shipping');
jest.mock('src/utils/handleErrorIfNeeded');
jest.mock('src/library/applicationState');
jest.mock('src/action');
jest.mock('src/library/generateTaxes');
const setShippingLinesWithCodeMock = mocked(changeShippingLineWithCode, true);
const getShippingMock = mocked(getShipping, true);
const getSummaryStateFromLibMock = mocked(getSummaryStateFromLib, true);
const handleErrorIfNeededMock = mocked(handleErrorIfNeeded, true);
const actionSetLoaderAndDisableButtonMock = mocked(actionSetLoaderAndDisableButton, true);
const generateTaxesMock = mocked(generateTaxes, true);
const getShippingFromLibMock = mocked(getShippingFromLib, true);

describe('testing postShippingLines', () => {

    const returnObject = {...baseReturnObject};
    const dispatch = jest.fn();
    const getState = jest.fn();
    const fakeInvalidData = {something: 'different'};
    const fakeShippingLine1: IShippingLine = {
        id: '0',
        description: 'fakeDescription1',
        amount: 100,
        code: '',
    };
    const fakeShippingLine2: IShippingLine = {
        id: '1',
        description: 'fakeDescription2',
        amount: 100,
        code: '',
    };
    const fakeShipping: IShipping = {
        selected_shipping: fakeShippingLine1,
        available_shipping_lines: [fakeShippingLine1, fakeShippingLine2],
        taxes: [],
        discounts: []
    };
    const actionSetLoaderAndDisableButtonFunctionMock = jest.fn();

    // what the library holds once Bold has taken the change: the line the page shows
    const libraryTakesChange = () => getShippingMock.mockReturnValue({...fakeShipping, selected_shipping: stateMock.data.application_state.shipping.selected_shipping});

    beforeEach(() => {
        jest.resetAllMocks();
        getState.mockReturnValue(stateMock);
        actionSetLoaderAndDisableButtonFunctionMock.mockName('actionSetLoaderAndDisableButton');
        actionSetLoaderAndDisableButtonMock.mockReturnValue(actionSetLoaderAndDisableButtonFunctionMock);
    });

    test('calling post shipping lines endpoint with getState returning undefined', async () => {
        getState.mockReturnValueOnce(undefined);
        await postShippingLines(dispatch, getState).catch((error) => {
            expect(error.message).toContain("Cannot destructure");
        });
        expect(setShippingLinesWithCodeMock).toHaveBeenCalledTimes(0);
        expect(actionSetLoaderAndDisableButtonMock).toHaveBeenCalledTimes(0);
        expect(dispatch).not.toHaveBeenCalledWith(generateTaxesMock);
    });

    test('calling post shipping lines endpoint with getState returning a different data structure', async () => {
        getState.mockReturnValueOnce(fakeInvalidData);
        const expectedError = new TypeError("Cannot destructure property `application_state` of 'undefined' or 'null'.");
        await postShippingLines(dispatch, getState).catch((error) => {
            expect(error.message).toContain("Cannot read properties");
        });
        expect(setShippingLinesWithCodeMock).toHaveBeenCalledTimes(0);
        expect(dispatch).not.toHaveBeenCalledWith(generateTaxesMock);
        expect(actionSetLoaderAndDisableButtonMock).toHaveBeenCalledTimes(0);
    });

    test('calling post shipping lines with same lines and checking that they don\'t switch', async () => {
        returnObject.success = true;
        setShippingLinesWithCodeMock.mockResolvedValue(returnObject);
        getShippingMock.mockReturnValueOnce(fakeShipping);
        stateMock.data.application_state.shipping.selected_shipping.id = fakeShippingLine1.id;
        setShippingLinesWithCodeMock.mockImplementation(async () => { libraryTakesChange(); return returnObject; });

        await postShippingLines(dispatch, getState).then(() => {
            expect(setShippingLinesWithCodeMock).toHaveBeenCalledTimes(1);
            expect(actionSetLoaderAndDisableButtonMock).toHaveBeenCalledTimes(2);
        });
    });

    test('calling post shipping lines with different lines and checking that they switch', async () => {
        returnObject.success = true;
        setShippingLinesWithCodeMock.mockResolvedValue(returnObject);
        getShippingMock.mockReturnValueOnce(fakeShipping);
        stateMock.data.application_state.shipping.selected_shipping.id = fakeShippingLine2.id;
        setShippingLinesWithCodeMock.mockImplementation(async () => { libraryTakesChange(); return returnObject; });

        await postShippingLines(dispatch, getState).then(() => {
            expect(setShippingLinesWithCodeMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
            expect(dispatch).toHaveBeenCalledWith(getSummaryStateFromLibMock);
            expect(dispatch).toHaveBeenCalledWith(generateTaxesMock);
            expect(actionSetLoaderAndDisableButtonMock).toHaveBeenCalledTimes(2);
        });
    });

    test('calling with same for previous and current selected shipping line', async () => {
        returnObject.success = true;
        getShippingMock.mockReturnValue(stateMock.data.application_state.shipping);

        await postShippingLines(dispatch, getState).then(() => {
            expect(setShippingLinesWithCodeMock).toHaveBeenCalledTimes(0);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(0);
            expect(dispatch).not.toHaveBeenCalledWith(getSummaryStateFromLibMock);
            expect(dispatch).not.toHaveBeenCalledWith(generateTaxesMock);
            expect(actionSetLoaderAndDisableButtonMock).toHaveBeenCalledTimes(1);
        });
    });

    test('the shipping loader is on from the start of the change until it has landed (the page and the payment frame wait on it)', async () => {
        returnObject.success = true;
        getShippingMock.mockReturnValueOnce(fakeShipping);
        stateMock.data.application_state.shipping.selected_shipping.id = fakeShippingLine2.id;
        const calls: Array<string> = [];
        actionSetLoaderAndDisableButtonMock.mockImplementation(((field: string, value: boolean) => {
            calls.push(`loader:${field}:${value}`);
            return actionSetLoaderAndDisableButtonFunctionMock;
        }) as never);
        setShippingLinesWithCodeMock.mockImplementation(async () => {
            calls.push('change');
            expect(isShippingLineChangeInFlight()).toBe(true);
            libraryTakesChange();
            return returnObject;
        });

        await postShippingLines(dispatch, getState);

        expect(calls).toEqual(['loader:shippingPageButton:true', 'change', 'loader:shippingPageButton:false']);
        expect(isShippingLineChangeInFlight()).toBe(false);
    });

    test('a failed change shows Bold\'s own line again and does not generate taxes', async () => {
        const failed = {...baseReturnObject, success: false};
        getShippingMock.mockReturnValue(fakeShipping);
        stateMock.data.application_state.shipping.selected_shipping.id = fakeShippingLine2.id;
        setShippingLinesWithCodeMock.mockResolvedValue(failed);
        // Bold kept its own line: reading it back puts that line on the page again
        dispatch.mockImplementation(async (action) => {
            if (action === getShippingFromLibMock) {
                stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine1};
            }
        });

        await postShippingLines(dispatch, getState);

        expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith(getShippingFromLibMock);
        expect(dispatch).not.toHaveBeenCalledWith(generateTaxesMock);
        expect(actionSetLoaderAndDisableButtonMock).toHaveBeenLastCalledWith('shippingPageButton', false);
    });

    test('the loader and the in-flight count are released when the change call throws', async () => {
        getShippingMock.mockReturnValueOnce(fakeShipping);
        stateMock.data.application_state.shipping.selected_shipping.id = fakeShippingLine2.id;
        setShippingLinesWithCodeMock.mockRejectedValue(new Error('network'));

        await expect(postShippingLines(dispatch, getState)).rejects.toThrow('network');

        expect(isShippingLineChangeInFlight()).toBe(false);
        expect(actionSetLoaderAndDisableButtonMock).toHaveBeenLastCalledWith('shippingPageButton', false);
    });

    describe('overlapping changes (the loader is cleared only when the order has settled)', () => {
        const loaderCalls = () => actionSetLoaderAndDisableButtonMock.mock.calls.map(call => `${call[0]}:${call[1]}`);

        test('a change that finishes while another is still running leaves the loader on', async () => {
            stateMock.data.application_state.shipping.selected_shipping.id = fakeShippingLine2.id;
            const releases: Array<() => void> = [];
            setShippingLinesWithCodeMock.mockImplementation(() => new Promise(resolve => {
                releases.push(() => { libraryTakesChange(); resolve({...baseReturnObject, success: true}); });
            }));
            getShippingMock.mockReturnValue(fakeShipping);

            const first = postShippingLines(dispatch, getState);
            const second = postShippingLines(dispatch, getState);
            expect(releases).toHaveLength(2);

            releases[0]();
            await first;
            expect(loaderCalls()).not.toContain('shippingPageButton:false');
            expect(isShippingLineChangeInFlight()).toBe(true);

            releases[1]();
            await second;
            expect(loaderCalls().filter(call => call === 'shippingPageButton:false')).toHaveLength(1);
            expect(isShippingLineChangeInFlight()).toBe(false);
        });

        test('a newer pick waiting for its debounced post keeps the loader on', async () => {
            stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine2};
            getShippingMock.mockReturnValue(fakeShipping);
            setShippingLinesWithCodeMock.mockImplementation(async () => {
                libraryTakesChange();
                // the shopper picks again while the change is running
                markShippingLinePickPending();
                return {...baseReturnObject, success: true};
            });

            await postShippingLines(dispatch, getState);

            expect(loaderCalls()).toEqual(['shippingPageButton:true']);
            expect(isShippingLineChangeInFlight()).toBe(false);
        });

        test('a pick that has been posted no longer holds the loader', async () => {
            stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine2};
            getShippingMock.mockReturnValue(fakeShipping);
            markShippingLinePickPending();
            setShippingLinesWithCodeMock.mockImplementation(async () => { libraryTakesChange(); return {...baseReturnObject, success: true}; });

            await postShippingLines(dispatch, getState);

            expect(loaderCalls()).toEqual(['shippingPageButton:true', 'shippingPageButton:false']);
        });

        test('N1: Bold answers with a line that has the same id but other fields: the loader is still released', async () => {
            stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine2};
            getShippingMock.mockReturnValue(fakeShipping);
            setShippingLinesWithCodeMock.mockImplementation(async () => {
                getShippingMock.mockReturnValue({
                    ...fakeShipping,
                    selected_shipping: {...fakeShippingLine2, description: 'Bold description', amount: 105, extra: 'field'} as IShippingLine,
                });
                return {...baseReturnObject, success: true};
            });

            await postShippingLines(dispatch, getState);

            expect(loaderCalls()).toEqual(['shippingPageButton:true', 'shippingPageButton:false']);
            expect(dispatch).not.toHaveBeenCalledWith(getShippingFromLibMock);
        });

        test('N1: answers out of order, library ends on the earlier pick and nothing is pending: resync from the library and release', async () => {
            stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine2};
            getShippingMock.mockReturnValue(fakeShipping);
            const releases: Array<() => void> = [];
            setShippingLinesWithCodeMock.mockImplementation(() => new Promise(resolve => {
                releases.push(() => resolve({...baseReturnObject, success: true}));
            }));
            const first = postShippingLines(dispatch, getState);
            const second = postShippingLines(dispatch, getState);

            // the later pick answers first, the earlier one last: the library holds line 1, the page line 2
            releases[1]();
            await second;
            getShippingMock.mockReturnValue({...fakeShipping, selected_shipping: fakeShippingLine1});
            releases[0]();
            await first;

            expect(dispatch).toHaveBeenCalledWith(getShippingFromLibMock);
            expect(loaderCalls().filter(call => call === 'shippingPageButton:false')).toHaveLength(1);
            expect(isShippingLineChangeInFlight()).toBe(false);
        });

        test('N4: a call with nothing to post leaves the loader on while another change is still running', async () => {
            stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine2};
            getShippingMock.mockReturnValue(fakeShipping);
            let release: () => void = () => undefined;
            setShippingLinesWithCodeMock.mockImplementation(() => new Promise(resolve => {
                release = () => { libraryTakesChange(); resolve({...baseReturnObject, success: true}); };
            }));
            const running = postShippingLines(dispatch, getState);

            // the library now holds the page's line, so this call finds nothing to post
            libraryTakesChange();
            await postShippingLines(dispatch, getState);
            expect(loaderCalls()).toEqual(['shippingPageButton:true']);

            release();
            await running;
            expect(loaderCalls()).toEqual(['shippingPageButton:true', 'shippingPageButton:false']);
        });
    });

    test('N2: a landed change marks the amount a wallet sheet was shown as stale', async () => {
        resetWalletOrderTotal();
        setWalletOrderTotalShown(5000);
        getShippingMock.mockReturnValue(fakeShipping);
        stateMock.data.application_state.shipping.selected_shipping = {...fakeShippingLine2};
        setShippingLinesWithCodeMock.mockImplementation(async () => { libraryTakesChange(); return {...baseReturnObject, success: true}; });

        await postShippingLines(dispatch, getState);

        expect(isWalletOrderTotalStale()).toBe(true);
    });
});
