import {
    displayFatalErrorFromTranslation,
    getHook,
    handleErrorIfNeeded,
    isOnlyFlashError,
    retrieveErrorFromResponse,
    setApplicationStateMetaDataFromResponse,
    setMetadata,
    displayDefaultFlashError
} from 'src/utils';
import {mocked} from 'jest-mock';
import {HistoryLocationState} from 'react-router';
import {
    apiErrors,
    httpStatusCode,
    IApiErrorResponse,
    IApiResponse,
    IFetchError
} from '@boldcommerce/checkout-frontend-library';
import {actionAddError} from 'src/action';
import {getThankYouUrl, notifyOrderComplete} from 'src/library/notifyOrderComplete';

jest.mock('src/utils/displayFatalErrorFromTranslation');
jest.mock('src/utils/standaloneHooks');
jest.mock('src/utils/retrieveErrorFromResponse');
jest.mock('src/utils/isOnlyFlashError');
jest.mock('src/utils/bugReporter');
jest.mock('src/utils/displayDefaultFlashError');
jest.mock('src/action/appAction');
jest.mock('src/library/notifyOrderComplete');

const displayFatalErrorFromTranslationMock = mocked(displayFatalErrorFromTranslation, true);
const getHooksMock = mocked(getHook, true);
const retrieveErrorFromResponseMock = mocked(retrieveErrorFromResponse, true);
const isOnlyFlashErrorMock = mocked(isOnlyFlashError, true);
const setMetadataMock = mocked(setMetadata, true);
const setApplicationStateMetaDataFromResponseMock = mocked(setApplicationStateMetaDataFromResponse, true);
const displayDefaultFlashErrorMock = mocked(displayDefaultFlashError, true);
const actionAddErrorMock = mocked(actionAddError, true);

describe('Test function handleErrorIfNeeded', () => {
    const dispatchMock = jest.fn();
    const stateMock = jest.fn();
    const historyMock = {replace: jest.fn()} as HistoryLocationState;
    const errorsFromResponseMock: Array<IApiErrorResponse> = [{
        message: 'some message',
        field: 'some field',
        type: 'some type',
        severity: 'some severity',
        sub_type: 'some sub type'
    }];

    const flashErrorFromResponseMock: Array<IApiErrorResponse> = [{
        message: 'some message',
        field: 'customer',
        type: 'order',
        severity: 'validation',
        sub_type: 'customer'
    }];

    const fetchError: IFetchError = {
        body: undefined,
        message: '',
        name: '',
        status: apiErrors.emptyAppState.status,
        statusText: undefined,
        metaData: undefined
    };

    const response = {
        status: 200,
        success: true,
        error: fetchError,
        response: {},
    };

    const fatalErrorDataSet = [
        {status: apiErrors.noCsrf.status, resResponse: {}, setApplicationStateMetaDataCalls: 1, errorsFromResponse:  undefined, displayErrorCalls: 1, dispatchCalls: 0, setMetadataCalls: 0, historyCall: 0, error: 'Got 1001 from the API'},
        {status: httpStatusCode.INTERNAL_SERVER_ERROR, resResponse: [], setApplicationStateMetaDataCalls: 1, displayErrorCalls: 1, dispatchCalls: 0, setMetadataCalls: 0, historyCall: 0, error: 'Got 500 from the API'},
        {status: 1, resResponse: [], setApplicationStateMetaDataCalls: 1, displayErrorCalls: 1, dispatchCalls: 0, setMetadataCalls: 1, historyCall: 0, error: ''},

    ];

    const errorDataSet = [
        {status: httpStatusCode.UNPROCESSABLE_ENTITY, resResponse: {errors: [{addressType: 'test'}], test: {}}, setApplicationStateMetaDataCalls: 1, errorsFromResponse: errorsFromResponseMock, displayErrorCalls: 0, dispatchCalls: 1, historyCall: 0, retrieveErrorFromResponseCall: 1, isOnlyFlashErrorCall: 0},
        {status: httpStatusCode.UNPROCESSABLE_ENTITY, resResponse: undefined, setApplicationStateMetaDataCalls: 1, errorsFromResponse: {}, displayErrorCalls: 0, dispatchCalls: 0, historyCall: 0, retrieveErrorFromResponseCall: 1, isOnlyFlashErrorCall: 0},
        {status: httpStatusCode.UNAUTHORIZED, resResponse: undefined, setApplicationStateMetaDataCalls: 1, errorsFromResponse: {}, displayErrorCalls: 0, dispatchCalls: 0, historyCall: 0, retrieveErrorFromResponseCall: 1, isOnlyFlashErrorCall: 0},
        {status: apiErrors.general.status, resResponse: {}, setApplicationStateMetaDataCalls: 1, errorsFromResponse: flashErrorFromResponseMock, displayErrorCalls: 0, dispatchCalls: 1, historyCall: 0, retrieveErrorFromResponseCall: 1, isOnlyFlashErrorCall: 1},
    ];

    const sessionDataSet = [
        {resResponse: {errors: [{message: 'Expired JWT'}]}, status: httpStatusCode.UNAUTHORIZED, error: 'Session Expired', retrieveErrorFromResponseCall: 1},
        {resResponse: {errors: [{message: 'Missing JWT'}]}, status: httpStatusCode.UNAUTHORIZED , error: 'Session Issues', retrieveErrorFromResponseCall: 1},
    ];

    const flashErrorSet = [
        {status: httpStatusCode.BAD_REQUEST, resResponse: {}, displayDefaultFlashErrorCalls: 1, errorsFromResponse: flashErrorFromResponseMock},
        {status: httpStatusCode.SERVICE_UNAVAILABLE, resResponse: {}, displayDefaultFlashErrorCalls: 1, errorsFromResponse: flashErrorFromResponseMock},
    ];

    const errorMessageSet = [
        {status: httpStatusCode.UNPROCESSABLE_ENTITY, errorsFromResponse: errorsFromResponseMock, expected: 'some message'},
        {status: httpStatusCode.UNPROCESSABLE_ENTITY, errorsFromResponse: [{...errorsFromResponseMock[0], message: 'There are insufficient payments to cover this order'}], expected: 'Payment failed. Please try again or select a different payment method in the "Pay With" section.'}
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        getHooksMock.mockReturnValueOnce(historyMock);
        isOnlyFlashErrorMock.mockReturnValue(true);
    });

    test.each(fatalErrorDataSet)(
        'handle error $status, with fatal Errors',
        ({status, resResponse, setApplicationStateMetaDataCalls, displayErrorCalls, dispatchCalls, setMetadataCalls, historyCall, error}) => {
            response.error = {...fetchError, status: status};
            response.response = resResponse as IApiResponse;

            expect(() => handleErrorIfNeeded(response, dispatchMock, stateMock)).toThrow(error);

            expect(setApplicationStateMetaDataFromResponseMock).toHaveBeenCalledTimes(setApplicationStateMetaDataCalls);
            expect(displayFatalErrorFromTranslationMock).toHaveBeenCalledTimes(displayErrorCalls);
            expect(dispatchMock).toHaveBeenCalledTimes(dispatchCalls);
            expect(setMetadataMock).toHaveBeenCalledTimes(setMetadataCalls);
            expect(historyMock.replace).toHaveBeenCalledTimes(historyCall);
        });

    test('422 is_processed off thank_you (checkout page): replaces to thank_you with the order id and notifies once', () => {
        const thankYouUrl = '/shopify/test/experience/thank_you?public_order_id=abc';
        mocked(getThankYouUrl).mockReturnValue(thankYouUrl);
        stateMock.mockReturnValue({data: {public_order_id: 'abc'}});
        retrieveErrorFromResponseMock.mockReturnValueOnce([{...errorsFromResponseMock[0], field: 'is_processed'}]);
        response.error = {...fetchError, status: httpStatusCode.UNPROCESSABLE_ENTITY};
        response.response = {errors: [{}]} as unknown as IApiResponse;

        expect(window.location.pathname).not.toMatch(/thank_you/);
        handleErrorIfNeeded(response, dispatchMock, stateMock);

        expect(getThankYouUrl).toHaveBeenCalledWith('abc');
        expect(historyMock.replace).toHaveBeenCalledWith(thankYouUrl);
        expect(notifyOrderComplete).toHaveBeenCalledTimes(1);
        expect(notifyOrderComplete).toHaveBeenCalledWith('abc');
        expect(dispatchMock).not.toHaveBeenCalled();
    });

    describe('422 is_processed while already on thank_you', () => {
        const originalLocation = window.location;
        afterEach(() => {
            Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
        });

        test.each(['/shopify/test/experience/thank_you', '/shopify/test/experience/thank_you/'])('%s: no replace, no notify, no reload', (pathname) => {
            const replace = jest.fn();
            Object.defineProperty(window, 'location', {configurable: true, value: {pathname, replace}});
            stateMock.mockReturnValue({data: {public_order_id: 'abc'}});
            retrieveErrorFromResponseMock.mockReturnValueOnce([{...errorsFromResponseMock[0], field: 'is_processed'}]);
            response.error = {...fetchError, status: httpStatusCode.UNPROCESSABLE_ENTITY};
            response.response = {errors: [{}]} as unknown as IApiResponse;

            handleErrorIfNeeded(response, dispatchMock, stateMock);

            expect(historyMock.replace).not.toHaveBeenCalled();
            expect(notifyOrderComplete).not.toHaveBeenCalled();
            expect(replace).not.toHaveBeenCalled();
            expect(dispatchMock).not.toHaveBeenCalled();
        });
    });

    test.each(errorDataSet)(
        'handle error status, with Errors 401 and 422 - or Error displaying Flash Message',
        ({status, resResponse, setApplicationStateMetaDataCalls, errorsFromResponse , displayErrorCalls, dispatchCalls, historyCall, retrieveErrorFromResponseCall, isOnlyFlashErrorCall}) => {
            response.error = {...fetchError, status: status};
            response.response = resResponse as IApiResponse;

            retrieveErrorFromResponseMock.mockReturnValue(errorsFromResponse as Array<IApiErrorResponse>);
            handleErrorIfNeeded(response, dispatchMock, stateMock);

            expect(setApplicationStateMetaDataFromResponseMock).toHaveBeenCalledTimes(setApplicationStateMetaDataCalls);
            expect(displayFatalErrorFromTranslationMock).toHaveBeenCalledTimes(displayErrorCalls);
            expect(dispatchMock).toHaveBeenCalledTimes(dispatchCalls);
            expect(historyMock.replace).toHaveBeenCalledTimes(historyCall);
            expect(retrieveErrorFromResponseMock).toHaveBeenCalledTimes(retrieveErrorFromResponseCall);
            expect(isOnlyFlashErrorMock).toHaveBeenCalledTimes(isOnlyFlashErrorCall);
        });

    test.each(sessionDataSet)(
        'handle error status, with Errors: errors',
        ({resResponse, error, status, retrieveErrorFromResponseCall}) => {
            response.error = {...fetchError, status: status};
            response.response = resResponse as IApiResponse;
            retrieveErrorFromResponseMock.mockReturnValue(resResponse.errors as Array<IApiErrorResponse>);

            expect(() => handleErrorIfNeeded(response, dispatchMock, stateMock)).toThrow(error);
            expect(retrieveErrorFromResponseMock).toHaveBeenCalledTimes(retrieveErrorFromResponseCall);
        });

    test.each(flashErrorSet)(
        'handle $status status for flash error',
        ({status, resResponse, displayDefaultFlashErrorCalls, errorsFromResponse}) => {
            response.error = {...fetchError, status: status};
            response.response = resResponse as IApiResponse;

            retrieveErrorFromResponseMock.mockReturnValue(errorsFromResponse as Array<IApiErrorResponse>);
            handleErrorIfNeeded(response, dispatchMock, stateMock);
            expect(displayDefaultFlashErrorMock).toHaveBeenCalledTimes(displayDefaultFlashErrorCalls);
        });

    test.each(errorMessageSet)(
        'handle error messages',
        ({status, errorsFromResponse, expected}) => {
            response.error = {...fetchError, status: status};

            retrieveErrorFromResponseMock.mockReturnValue(errorsFromResponse as Array<IApiErrorResponse>);
            handleErrorIfNeeded(response, dispatchMock, stateMock);
            expect(actionAddErrorMock).toHaveBeenCalledWith(expect.objectContaining({message: expected}));
        });

    test('422 from validate_address with field "address" is added against the address type, with Bold\'s message', () => {
        const overrideMessage = 'We couldn\'t find this street address. Please check the street number, street name and postal code.';
        stateMock.mockReturnValue({errors: []});
        retrieveErrorFromResponseMock.mockReturnValueOnce([{message: overrideMessage, field: 'address', type: 'validation', severity: 'validation', sub_type: ''}]);
        response.error = {...fetchError, status: httpStatusCode.UNPROCESSABLE_ENTITY};
        response.response = {} as IApiResponse;

        handleErrorIfNeeded(response, dispatchMock, stateMock, 'shipping');

        expect(actionAddErrorMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledWith(expect.objectContaining({field: 'address', message: overrideMessage, address_type: 'shipping'}));
    });

});
