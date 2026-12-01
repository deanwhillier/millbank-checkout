import {
    baseReturnObject, IApiBatchResponse, IApiSubrequestErrorsResponse,
    IApiSubrequestSuccessResponse,
} from '@boldcommerce/checkout-frontend-library';
import {mocked} from 'jest-mock';
import {
    handleBatchSuccess,
    validateBatchResponse,
} from 'src/library';
import {stateMock} from 'src/mocks';
import {applicationStateMock} from '@boldcommerce/checkout-frontend-library/lib/variables/mocks';
import {handleErrorIfNeeded} from 'src/utils';

jest.mock('src/library/handleBatchSuccess');
jest.mock('src/utils/handleErrorIfNeeded');
const handleBatchSuccessMock = mocked(handleBatchSuccess, true);
const handleErrorIfNeededMock = mocked(handleErrorIfNeeded, true);


describe('testing validateBatchResponse', () => {
    const returnObject = {...baseReturnObject};
    const dispatchMock = jest.fn();
    const getStateMock = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        dispatchMock.mockReturnValue(Promise.resolve());
        getStateMock.mockReturnValue(stateMock);
    });

    afterEach(() => {
        jest.resetAllMocks();
    });

    const validateEmailSubrequest: IApiSubrequestSuccessResponse = {
        'status_code': 200,
        'method': 'GET',
        'endpoint': '/validate_email_address'
    };

    const addGuestCustomerSubrequest: IApiSubrequestSuccessResponse = {
        'data': {
            application_state: undefined,
            customer: stateMock.data.application_state.customer
        },
        'status_code': 200,
        'method': 'POST',
        'endpoint': '/customer/guest'
    };

    const addShippingSubrequest: IApiSubrequestSuccessResponse = {
        'data': {
            application_state: undefined,
            address: stateMock.data.application_state.addresses.shipping
        },
        'status_code': 200,
        'method': 'POST',
        'endpoint': '/addresses/shipping'
    };

    const addShippingSubrequestFail: IApiSubrequestErrorsResponse = {
        'errors': [
            {
                'message': 'The postal code provided is not valid.',
                'type': 'order',
                'field': 'postal_code',
                'severity': 'validation',
                'sub_type': 'shipping_address'
            }
        ],
        'status_code': 400,
        'method': 'POST',
        'endpoint': '/addresses/shipping'
    };

    const addBillingSubrequest: IApiSubrequestSuccessResponse = {
        'data': {
            application_state: undefined,
            address: stateMock.data.application_state.addresses.billing
        },
        'status_code': 200,
        'method': 'POST',
        'endpoint': '/addresses/billing'
    };

    test('handle validateBatchResponse with fail', async () => {
        const batchResponse : IApiBatchResponse = {
            data: [validateEmailSubrequest , addGuestCustomerSubrequest, addShippingSubrequestFail],
            application_state: applicationStateMock
        };

        const newReturnObj = {...returnObject, success: false, response: batchResponse, errors: [
            {
                'message': 'The postal code provided is not valid.',
                'type': 'order',
                'field': 'postal_code',
                'severity': 'validation',
                'sub_type': 'shipping_address'
            }
        ]};

        await validateBatchResponse(dispatchMock, getStateMock, newReturnObj);

        expect(handleBatchSuccessMock).toHaveBeenCalledTimes(2);
        expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
    });

    test('handle validateBatchResponse with no fails', async () => {
        const batchResponse : IApiBatchResponse = {
            data: [validateEmailSubrequest , addGuestCustomerSubrequest, addShippingSubrequest, addBillingSubrequest],
            application_state: applicationStateMock
        };

        const newReturnObj = {...returnObject, success: true, response: batchResponse};

        await validateBatchResponse(dispatchMock, getStateMock, newReturnObj);

        expect(handleBatchSuccessMock).toHaveBeenCalledTimes(4);
        expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(0);
    });

    test('handle validateBatchResponse with fail, no data', async () => {
        const newReturnObj = {...returnObject, success: false,  errors: [
            {
                'code': '02-00',
                'message': 'Something went wrong. Please try again later.',
                'type': 'checkout.unexpected_error'
            }
        ]};

        await validateBatchResponse(dispatchMock, getStateMock, newReturnObj);

        expect(handleErrorIfNeededMock).toHaveBeenCalledTimes(1);
    });

    describe('address override on the address post (422)', () => {
        const overrideMessage = 'We couldn\'t find this street address. Please check the street number, street name and postal code.';
        const subrequest = (endpoint: string) => ({
            'errors': [{field: 'address', error_message: overrideMessage}],
            'status_code': 422,
            'method': 'POST',
            endpoint,
        } as unknown as IApiSubrequestErrorsResponse);

        test('attaches a shipping post error with field address to the shipping address', async () => {
            const batchResponse : IApiBatchResponse = {data: [subrequest('/addresses/shipping')], application_state: applicationStateMock};
            await validateBatchResponse(dispatchMock, getStateMock, {...returnObject, success: false, response: batchResponse});

            expect(dispatchMock).toHaveBeenCalledWith(expect.objectContaining({
                payload: expect.objectContaining({field: 'address', message: overrideMessage, address_type: 'shipping'}),
            }));
        });

        test('attaches a billing post error to billing when billing has its own form', async () => {
            getStateMock.mockReturnValue({...stateMock, appSetting: {...stateMock.appSetting, billingType: 'custom'}});
            const batchResponse : IApiBatchResponse = {data: [subrequest('/addresses/billing')], application_state: applicationStateMock};
            await validateBatchResponse(dispatchMock, getStateMock, {...returnObject, success: false, response: batchResponse});

            expect(dispatchMock).toHaveBeenCalledWith(expect.objectContaining({
                payload: expect.objectContaining({field: 'address', message: overrideMessage, address_type: 'billing'}),
            }));
        });

        test('shows a billing post error on shipping when billing is the same as shipping', async () => {
            getStateMock.mockReturnValue({...stateMock, appSetting: {...stateMock.appSetting, billingType: 'same'}});
            const batchResponse : IApiBatchResponse = {data: [subrequest('/addresses/billing')], application_state: applicationStateMock};
            await validateBatchResponse(dispatchMock, getStateMock, {...returnObject, success: false, response: batchResponse});

            expect(dispatchMock).toHaveBeenCalledWith(expect.objectContaining({
                payload: expect.objectContaining({address_type: 'shipping'}),
            }));
        });
    });

});
