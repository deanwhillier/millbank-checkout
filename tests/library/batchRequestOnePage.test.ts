import {mocked} from 'jest-mock';
import {stateMock} from 'src/mocks';
import {
    validateBatchResponse,
    batchRequestOnePage,
    getPayloadForPostShippingAddress,
    getPayloadForPostBillingAddress,
    getPayloadForGetShippingLines, getPayloadForGenerateTaxes,
} from 'src/library';
import {actionSetAppStateValid, actionSetButtonDisable, actionSetLoader} from 'src/action';
import {apiTypeKeys, baseReturnObject, batchRequest, IBatchableRequest} from '@boldcommerce/checkout-frontend-library';
import {clearAddressPosted, isAddressHeldByBold} from 'src/utils';

jest.mock('src/action');
jest.mock('src/library/validateBatchResponse');
jest.mock('src/library/getPayloadForPostShippingAddress');
jest.mock('src/library/getPayloadForPostBillingAddress');
jest.mock('src/library/getPayloadForGetShippingLines');
jest.mock('src/library/getPayloadForGenerateTaxes');
jest.mock('@boldcommerce/checkout-frontend-library/lib/batch');

const batchRequestMock = mocked(batchRequest, true);
const validateBatchResponseMock = mocked(validateBatchResponse, true);
const actionSetLoaderMock = mocked(actionSetLoader, true);
const actionSetButtonDisableMock = mocked(actionSetButtonDisable, true);
const actionSetAppStateValidMock = mocked(actionSetAppStateValid, true);
const getPayloadForPostShippingAddressMock = mocked(getPayloadForPostShippingAddress, true);
const getPayloadForPostBillingAddressMock = mocked(getPayloadForPostBillingAddress, true);
const getPayloadForGetShippingLinesMock = mocked(getPayloadForGetShippingLines, true);
const getPayloadForGenerateTaxesMock = mocked(getPayloadForGenerateTaxes, true);

describe('testing batchRequestOnePage', () => {
    const dispatch = jest.fn();
    const getState = jest.fn();
    const successReturnObject = {...baseReturnObject, success: true};

    beforeEach(() => {
        jest.resetAllMocks();
        validateBatchResponseMock.mockReturnValue(Promise.resolve());
        batchRequestMock.mockReturnValue(Promise.resolve(successReturnObject));
    });

    test('Send batch request with require shipping', async () => {
        const newStateMock = {...stateMock};
        newStateMock.data.initial_data.requires_shipping = true;
        getState.mockReturnValueOnce(newStateMock);

        getPayloadForPostShippingAddressMock.mockReturnValue({apiType: apiTypeKeys.setShippingAddress, payload: {}} as IBatchableRequest);
        getPayloadForPostBillingAddressMock.mockReturnValue({apiType: apiTypeKeys.setBillingAddress, payload: {}} as IBatchableRequest);
        getPayloadForGetShippingLinesMock.mockReturnValue({apiType: apiTypeKeys.getShippingLines, payload: {}} as IBatchableRequest);
        getPayloadForGenerateTaxesMock.mockReturnValue({apiType: apiTypeKeys.setTaxes, payload: {}} as IBatchableRequest);

        const batchRequestOnePageThunk = batchRequestOnePage(true, true, true);
        await batchRequestOnePageThunk(dispatch, getState).then(() => {
            expect(actionSetLoaderMock).toHaveBeenCalledTimes(1);
            expect(getPayloadForPostShippingAddressMock).toHaveBeenCalledTimes(1);
            expect(getPayloadForPostBillingAddressMock).toHaveBeenCalledTimes(1);
            expect(getPayloadForGetShippingLinesMock).toHaveBeenCalledTimes(1);
            expect(getPayloadForGenerateTaxesMock).toHaveBeenCalledTimes(1);
            expect(batchRequestMock).toHaveBeenCalledTimes(1);
            expect(validateBatchResponseMock).toHaveBeenCalledTimes(1);
            expect(actionSetAppStateValidMock).toHaveBeenCalledTimes(1);
            expect(actionSetButtonDisableMock).toHaveBeenCalledTimes(0);
        });
    });

    test('Send batch request with not require shipping', async () => {
        getState.mockReturnValueOnce(stateMock);

        getPayloadForPostShippingAddressMock.mockReturnValue({apiType: apiTypeKeys.setShippingAddress, payload: {}} as IBatchableRequest);
        getPayloadForPostBillingAddressMock.mockReturnValue({apiType: apiTypeKeys.setBillingAddress, payload: {}} as IBatchableRequest);
        getPayloadForGetShippingLinesMock.mockReturnValue(null);
        getPayloadForGenerateTaxesMock.mockReturnValue({apiType: apiTypeKeys.setTaxes, payload: {}} as IBatchableRequest);

        const batchRequestOnePageThunk = batchRequestOnePage(true, true, false);
        await batchRequestOnePageThunk(dispatch, getState).then(() => {
            expect(batchRequestMock).toHaveBeenCalledTimes(1);
            expect(validateBatchResponseMock).toHaveBeenCalledTimes(1);
            expect(actionSetLoaderMock).toHaveBeenCalledTimes(2);
            expect(actionSetAppStateValidMock).toHaveBeenCalledTimes(2);
            expect(actionSetButtonDisableMock).toHaveBeenCalledTimes(1);
        });
    });

    test('Not send batch request when the payload is empty', async () => {
        getState.mockReturnValueOnce(stateMock);

        getPayloadForPostShippingAddressMock.mockReturnValue(null);
        getPayloadForPostBillingAddressMock.mockReturnValue(null);
        getPayloadForGetShippingLinesMock.mockReturnValue(null);
        getPayloadForGenerateTaxesMock.mockReturnValue(null);

        const batchRequestOnePageThunk = batchRequestOnePage(true, true, false);
        await batchRequestOnePageThunk(dispatch, getState).then(() => {
            expect(batchRequestMock).toHaveBeenCalledTimes(0);
        });
    });

    test('remembers the posted addresses when Bold accepted them, so a normalized copy still counts as held', async () => {
        clearAddressPosted();
        const newStateMock = {...stateMock};
        newStateMock.data.initial_data.requires_shipping = true;
        getState.mockReturnValue(newStateMock);
        const shipping = {first_name: 'A', address_line_1: '1 Main St', postal_code: 't2p1j9'};
        getPayloadForPostShippingAddressMock.mockReturnValue({apiType: apiTypeKeys.setShippingAddress, payload: shipping} as unknown as IBatchableRequest);
        getPayloadForPostBillingAddressMock.mockReturnValue(null);
        getPayloadForGetShippingLinesMock.mockReturnValue(null);
        getPayloadForGenerateTaxesMock.mockReturnValue(null);
        batchRequestMock.mockReturnValue(Promise.resolve({...successReturnObject, response: {data: [{endpoint: '/addresses/shipping', status_code: 200, method: 'POST'}]}} as never));

        await batchRequestOnePage(true, false, true)(dispatch, getState);

        // the library copy right after the post is {} in this test; redux equals what was posted
        expect(isAddressHeldByBold('shipping', shipping, {})).toBe(true);
        expect(isAddressHeldByBold('billing', shipping, {})).toBe(false);
    });

    test('does not remember an address whose post was not accepted', async () => {
        clearAddressPosted();
        getState.mockReturnValue(stateMock);
        const shipping = {first_name: 'A', address_line_1: '1 Main St', postal_code: 't2p1j9'};
        getPayloadForPostShippingAddressMock.mockReturnValue({apiType: apiTypeKeys.setShippingAddress, payload: shipping} as unknown as IBatchableRequest);
        getPayloadForPostBillingAddressMock.mockReturnValue(null);
        getPayloadForGetShippingLinesMock.mockReturnValue(null);
        getPayloadForGenerateTaxesMock.mockReturnValue(null);
        batchRequestMock.mockReturnValue(Promise.resolve({...successReturnObject, success: false, response: {data: [{endpoint: '/addresses/shipping', status_code: 422, method: 'POST'}]}} as never));

        await batchRequestOnePage(true, false, true)(dispatch, getState);

        expect(isAddressHeldByBold('shipping', shipping, {})).toBe(false);
    });


    test.each([201, 204])('records the posted address when Bold answers the sub-request with %s', async (statusCode) => {
        clearAddressPosted();
        getState.mockReturnValue(stateMock);
        const shipping = {first_name: 'A', address_line_1: '1 Main St', postal_code: 't2p1j9'};
        getPayloadForPostShippingAddressMock.mockReturnValue({apiType: apiTypeKeys.setShippingAddress, payload: shipping} as unknown as IBatchableRequest);
        getPayloadForPostBillingAddressMock.mockReturnValue(null);
        getPayloadForGetShippingLinesMock.mockReturnValue(null);
        getPayloadForGenerateTaxesMock.mockReturnValue(null);
        batchRequestMock.mockReturnValue(Promise.resolve({...successReturnObject, response: {data: [{endpoint: '/addresses/shipping', status_code: statusCode, method: 'POST'}]}} as never));

        await batchRequestOnePage(true, false, true)(dispatch, getState);

        expect(isAddressHeldByBold('shipping', shipping, {})).toBe(true);
    });

});
