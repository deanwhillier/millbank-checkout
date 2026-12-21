import {
    baseReturnObject,
    httpStatusCode,
    ILifeField,
    processOrder as processOrderLib,
} from '@boldcommerce/checkout-frontend-library';
import {mocked} from 'jest-mock';
import {HistoryLocationState} from 'react-router';
import {actionSetAppStateValid, actionShowHideOverlayContent, SET_VALID, SHOW_HIDE_OVERLAY} from 'src/action';
import {checkErrorAndProceedToNextPage, getApplicationStateFromLib, notifyOrderComplete, processOrder} from 'src/library';
import {stateMock} from 'src/mocks';
import {callEpsProcessOrder, getCheckoutUrl, handleErrorIfNeeded} from 'src/utils';
import {ITotals} from 'src/types';
import {errorFields, errorSeverities, errorShowType, errorSubTypes, errorTypes} from 'src/constants';
import {useRemoveAllFlashErrors} from 'src/hooks';

jest.mock('@boldcommerce/checkout-frontend-library/lib/order');
jest.mock('src/action');
jest.mock('src/hooks');
jest.mock('src/library/checkErrorAndProceedToNextPage');
jest.mock('src/library/notifyOrderComplete');
jest.mock('src/utils/handleErrorIfNeeded');
jest.mock('src/utils/callEpsProcessOrder');
const processOrderLibMock = mocked(processOrderLib, true);
const actionShowHideOverlayContentMock = mocked(actionShowHideOverlayContent, true);
const checkErrorAndProceedToNextPageMock = mocked(checkErrorAndProceedToNextPage, true);
const notifyOrderCompleteMock = mocked(notifyOrderComplete, true);
const handleErrorIfNeededMock = mocked(handleErrorIfNeeded , true);
const useRemoveAllFlashErrorsMock = mocked(useRemoveAllFlashErrors , true);
const actionSetAppStateValidMock = mocked(actionSetAppStateValid , true);
const callEpsProcessOrderMock = mocked(callEpsProcessOrder, true);

const FIRST_PASS_ORDER_TOTAL = 3499;
const FIRST_PASS_TOTALS: ITotals = {totalSubtotal: FIRST_PASS_ORDER_TOTAL, totalFees: 0, totalTaxes: 0, totalAdditionalFees: 0, totalOrder: FIRST_PASS_ORDER_TOTAL, totalPaid: 0, totalDiscounts: 0, totalAmountDue: FIRST_PASS_ORDER_TOTAL};
const CLIENT_SECRET_TOKEN = 'client-secret-token';

describe('testing checkErrorAndProceedToNextPage', () => {
    const dispatch = jest.fn();
    const getState = jest.fn();
    const checkErrorAndProceedToNextPageThunkMock = jest.fn();
    const returnObject = {...baseReturnObject};
    const historyMock = {replace: jest.fn()} as HistoryLocationState;
    const showHideAction = {type: SHOW_HIDE_OVERLAY, payload: {shown: false}};
    const setValidAction = {type: SET_VALID, payload: {'test': false}};

    beforeEach(() => {
        jest.resetAllMocks();
        window.shopAlias = 'test';
        window.platformType = 'shopify';
        dispatch.mockReturnValue(Promise.resolve());
        getState.mockReturnValue(stateMock);
        processOrderLibMock.mockReturnValue(Promise.resolve(returnObject));
        checkErrorAndProceedToNextPageMock.mockReturnValue(checkErrorAndProceedToNextPageThunkMock);
        actionShowHideOverlayContentMock.mockReturnValue(showHideAction);
        actionSetAppStateValidMock.mockReturnValue(setValidAction);
    });

    test('call without errors on state and success true', async () => {
        const successReturnObj = {...baseReturnObject, success: true, response: {}};
        processOrderLibMock.mockReturnValueOnce(Promise.resolve(successReturnObj));
        const noErrorsState = {...stateMock, errors: []};
        getState.mockReturnValue(noErrorsState);

        const processOrderThunk = processOrder(historyMock);
        await processOrderThunk(dispatch, getState).then(() => {
            expect(getState).toHaveBeenCalledTimes(3);
            expect(processOrderLibMock).toHaveBeenCalledTimes(1);
            expect(useRemoveAllFlashErrorsMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledWith(successReturnObj, dispatch, getState);
            expect(notifyOrderCompleteMock).toHaveBeenCalledTimes(1);
            expect(notifyOrderCompleteMock).toHaveBeenCalledWith(stateMock.data.public_order_id);
            expect(checkErrorAndProceedToNextPageMock).toHaveBeenCalledTimes(1);
            expect(checkErrorAndProceedToNextPageMock).toHaveBeenCalledWith('thank_you', 'paymentPageButton', historyMock, true);
            expect(dispatch).toHaveBeenCalledTimes(5);
            expect(dispatch).toHaveBeenCalledWith(checkErrorAndProceedToNextPageThunkMock);
            expect(dispatch).toHaveBeenCalledWith(getApplicationStateFromLib);
            expect(dispatch).toHaveBeenCalledWith(showHideAction);

        });
    });

    test('call without errors on state and success true with handleSCA', async () => {
        const successReturnObj = {...baseReturnObject, success: true, status: httpStatusCode.ACCEPTED, response: {handleSCA: true}};
        processOrderLibMock.mockReturnValueOnce(Promise.resolve(successReturnObj));
        const noErrorsState = {...stateMock, errors: []};
        getState.mockReturnValue(noErrorsState);

        const processOrderThunk = processOrder(historyMock);
        await processOrderThunk(dispatch, getState).then(() => {
            expect(getState).toHaveBeenCalledTimes(2);
            expect(processOrderLibMock).toHaveBeenCalledTimes(1);
            expect(useRemoveAllFlashErrorsMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledWith(successReturnObj, dispatch, getState);
            expect(checkErrorAndProceedToNextPageMock).toHaveBeenCalledTimes(0);
            expect(notifyOrderCompleteMock).not.toHaveBeenCalled();
            expect(callEpsProcessOrderMock).not.toHaveBeenCalled();
            expect(dispatch).toHaveBeenCalledTimes(2);
            expect(dispatch).toHaveBeenCalledWith(setValidAction);
            expect(dispatch).toHaveBeenCalledWith(setValidAction);

        });
    });

    test('a 202 with totals and required life fields hands the first pass totals and the response token to callEpsProcessOrder', async () => {
        const secondPassThunk = jest.fn();
        callEpsProcessOrderMock.mockReturnValue(secondPassThunk);
        const acceptedReturnObj = {...baseReturnObject, success: true, status: httpStatusCode.ACCEPTED, response: {clientSecretToken: CLIENT_SECRET_TOKEN}};
        processOrderLibMock.mockReturnValueOnce(Promise.resolve(acceptedReturnObj));
        getState.mockReturnValue({...stateMock, errors: []});
        const lifeFields: Array<ILifeField> = [];
        const thankYouLifeFields: Array<ILifeField> = [];

        await processOrder(historyMock, FIRST_PASS_TOTALS, lifeFields, thankYouLifeFields)(dispatch, getState);

        expect(callEpsProcessOrderMock).toHaveBeenCalledTimes(1);
        expect(callEpsProcessOrderMock.mock.calls[0][1]).toBe(FIRST_PASS_TOTALS);
        expect(callEpsProcessOrderMock).toHaveBeenCalledWith(historyMock, FIRST_PASS_TOTALS, lifeFields, thankYouLifeFields, CLIENT_SECRET_TOKEN);
        expect(dispatch).toHaveBeenCalledWith(secondPassThunk);
        expect(checkErrorAndProceedToNextPageMock).not.toHaveBeenCalled();
        expect(notifyOrderCompleteMock).not.toHaveBeenCalled();
    });

    test('call without errors on state and success false', async () => {
        const successReturnObj = {...baseReturnObject, success: false, response: {}};
        processOrderLibMock.mockReturnValueOnce(Promise.resolve(successReturnObj));
        const noErrorsState = {...stateMock, errors: []};
        getState.mockReturnValue(noErrorsState);

        const processOrderThunk = processOrder(historyMock);
        await processOrderThunk(dispatch, getState).then(() => {
            expect(getState).toHaveBeenCalledTimes(3);
            expect(processOrderLibMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledWith(successReturnObj, dispatch, getState);
            expect(checkErrorAndProceedToNextPageMock).toHaveBeenCalledTimes(0);
            expect(notifyOrderCompleteMock).not.toHaveBeenCalled();
            expect(dispatch).toHaveBeenCalledTimes(2);
            expect(dispatch).not.toHaveBeenCalledWith(checkErrorAndProceedToNextPageThunkMock);
            expect(dispatch).not.toHaveBeenCalledWith(getApplicationStateFromLib);
            expect(dispatch).toHaveBeenCalledWith(showHideAction);
        });
    });

    test('call with errors on state', async () => {
        const processOrderThunk = processOrder(historyMock);
        await processOrderThunk(dispatch, getState).then(() => {
            expect(getState).toHaveBeenCalledTimes(2);
            expect(processOrderLibMock).toHaveBeenCalledTimes(0);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(0);
            expect(checkErrorAndProceedToNextPageMock).toHaveBeenCalledTimes(0);
            expect(dispatch).toHaveBeenCalledTimes(2);
            expect(dispatch).not.toHaveBeenCalledWith(checkErrorAndProceedToNextPageThunkMock);
            expect(dispatch).not.toHaveBeenCalledWith(getApplicationStateFromLib);
            expect(dispatch).toHaveBeenCalledWith(showHideAction);
        });
    });

    test('testing with inventory issue', async () => {

        const successReturnObj = {...baseReturnObject, success: false};
        processOrderLibMock.mockReturnValueOnce(Promise.resolve(successReturnObj));
        const noErrorsState = {...stateMock, errors: []};
        const errorsState = {...stateMock, errors: [{
                type: errorTypes.order,
                field: errorFields.inventory,
                severity: errorSeverities.validation,
                sub_type: errorSubTypes.insufficient_stock,
                showType: errorShowType.none,
                section: '',
                term: ''
            }]};

        getState
            .mockReturnValueOnce(noErrorsState)
            .mockReturnValueOnce(noErrorsState)
            .mockReturnValueOnce(errorsState);
        const processOrderThunk = processOrder(historyMock);

        await processOrderThunk(dispatch, getState).then(() => {
            expect(getState).toHaveBeenCalledTimes(3);
            expect(processOrderLibMock).toHaveBeenCalledTimes(1);
            expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
            expect(checkErrorAndProceedToNextPageMock).toHaveBeenCalledTimes(0);
            expect(dispatch).toHaveBeenCalledTimes(2);
            expect(dispatch).toHaveBeenCalledWith(showHideAction);
            expect(historyMock.replace).toHaveBeenCalledTimes(1);
            expect(historyMock.replace).toHaveBeenCalledWith(getCheckoutUrl('out_of_stock'));
        });
    });
});
