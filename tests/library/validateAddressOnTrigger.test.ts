import {mocked} from 'jest-mock';
import {getBillingAddress, getShippingAddress} from '@boldcommerce/checkout-frontend-library';
import {validateAddressOnTrigger, validateBillingAddress, validateShippingAddress} from 'src/library';
import {clearAddressAttempted, clearAddressRejected, markAddressRejected, wasAddressRejected} from 'src/utils';
import {actionRemoveErrorByAddressType, actionSetAppStateValid, actionSetLoader} from 'src/action';
import {Constants} from 'src/constants';
import {stateMock} from 'src/mocks';

jest.mock('src/library/validateShippingAddress');
jest.mock('src/library/validateBillingAddress');
jest.mock('src/action');
jest.mock('@boldcommerce/checkout-frontend-library', () => ({
    ...jest.requireActual('@boldcommerce/checkout-frontend-library'),
    getShippingAddress: jest.fn(),
    getBillingAddress: jest.fn(),
}));

const validateBillingAddressMock = mocked(validateBillingAddress, true);
const getShippingAddressMock = mocked(getShippingAddress, true);
const getBillingAddressMock = mocked(getBillingAddress, true);
const actionRemoveErrorByAddressTypeMock = mocked(actionRemoveErrorByAddressType, true);
const actionSetAppStateValidMock = mocked(actionSetAppStateValid, true);
const actionSetLoaderMock = mocked(actionSetLoader, true);

describe('validateAddressOnTrigger', () => {
    const dispatch = jest.fn();
    const getState = jest.fn();
    const complete = {first_name: 'A', last_name: 'B', address_line_1: '1 Main St', city: 'Town', country_code: 'US', province_code: 'NY', postal_code: '10001'};
    const makeState = (shipping: Record<string, unknown>, billingType = 'same') => ({
        ...stateMock,
        appSetting: {...stateMock.appSetting, billingType},
        data: {...stateMock.data, application_state: {...stateMock.data.application_state, addresses: {shipping, billing: {...complete}}}},
    });

    beforeEach(() => {
        jest.resetAllMocks();
        clearAddressAttempted();
        clearAddressRejected();
        dispatch.mockResolvedValue(undefined);
        validateBillingAddressMock.mockReturnValue(jest.fn());
        getShippingAddressMock.mockReturnValue({} as never);
        getBillingAddressMock.mockReturnValue({} as never);
    });

    test('validates a complete, changed shipping address (and billing when the same)', async () => {
        getState.mockReturnValue(makeState(complete));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).toHaveBeenCalledWith(validateShippingAddress);
        expect(validateBillingAddressMock).toHaveBeenCalledTimes(1);
    });

    test('does not validate billing separately when billing differs', async () => {
        getState.mockReturnValue(makeState(complete, 'custom'));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).toHaveBeenCalledWith(validateShippingAddress);
        expect(validateBillingAddressMock).not.toHaveBeenCalled();
    });

    test('validates a billing address', async () => {
        getState.mockReturnValue(makeState(complete, 'custom'));
        await validateAddressOnTrigger(Constants.BILLING)(dispatch, getState);
        expect(validateBillingAddressMock).toHaveBeenCalledTimes(1);
        expect(dispatch).not.toHaveBeenCalledWith(validateShippingAddress);
    });

    test.each(['postal_code', 'province_code', 'city', 'address_line_1'])('does nothing for a partial address (missing %s)', async (field) => {
        getState.mockReturnValue(makeState({...complete, [field]: ''}));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('does nothing when the address was already sent as is', async () => {
        getState.mockReturnValue(makeState(complete));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        dispatch.mockClear();
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('validates again once the address has changed', async () => {
        getState.mockReturnValue(makeState(complete));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        dispatch.mockClear();
        getState.mockReturnValue(makeState({...complete, address_line_1: '2 Main St'}));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).toHaveBeenCalledWith(validateShippingAddress);
    });

    test('does nothing when Bold already holds this address', async () => {
        getShippingAddressMock.mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState(complete));
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('an address Bold holds after a rejection: clears the error and marks valid, without validating, a loader or batch flags', async () => {
        getShippingAddressMock.mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState(complete));
        markAddressRejected(Constants.SHIPPING);
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).not.toHaveBeenCalledWith(validateShippingAddress);
        expect(actionRemoveErrorByAddressTypeMock).toHaveBeenCalledWith(Constants.SHIPPING);
        expect(actionSetAppStateValidMock).toHaveBeenCalledWith('shippingAddress', true);
        expect(actionSetAppStateValidMock).toHaveBeenCalledWith('updatedShippingAddress', true);
        expect(actionSetAppStateValidMock).not.toHaveBeenCalledWith('batchPostShippingAddress', expect.anything());
        expect(actionSetLoaderMock).not.toHaveBeenCalled();
        expect(wasAddressRejected(Constants.SHIPPING)).toBe(false);
    });

    test('same for billing', async () => {
        getBillingAddressMock.mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState(complete, 'custom'));
        markAddressRejected(Constants.BILLING);
        await validateAddressOnTrigger(Constants.BILLING)(dispatch, getState);
        expect(validateBillingAddressMock).not.toHaveBeenCalled();
        expect(actionSetAppStateValidMock).toHaveBeenCalledWith('billingAddress', true);
        expect(actionRemoveErrorByAddressTypeMock).toHaveBeenCalledWith(Constants.BILLING);
    });

    test('a rejection of billing does not lift the held shortcut for shipping', async () => {
        getShippingAddressMock.mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState(complete));
        markAddressRejected(Constants.BILLING);
        await validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('two triggers at once (autocomplete) validate once', async () => {
        getState.mockReturnValue(makeState(complete));
        await Promise.all([
            validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState),
            validateAddressOnTrigger(Constants.SHIPPING)(dispatch, getState),
        ]);
        expect(dispatch.mock.calls.filter(call => call[0] === validateShippingAddress)).toHaveLength(1);
    });
});
