import {mocked} from 'jest-mock';
import {getBillingAddress, getShippingAddress} from '@boldcommerce/checkout-frontend-library';
import {validateAddressesBeforeOrder, validateBillingAddress, validateShippingAddress} from 'src/library';
import {stateMock} from 'src/mocks';

jest.mock('src/library/validateShippingAddress');
jest.mock('src/library/validateBillingAddress');
jest.mock('@boldcommerce/checkout-frontend-library', () => ({
    ...jest.requireActual('@boldcommerce/checkout-frontend-library'),
    getShippingAddress: jest.fn(),
    getBillingAddress: jest.fn(),
}));

const validateBillingAddressMock = mocked(validateBillingAddress, true);
const getShippingAddressMock = mocked(getShippingAddress, true);
const getBillingAddressMock = mocked(getBillingAddress, true);

describe('validateAddressesBeforeOrder', () => {
    const dispatch = jest.fn();
    const getState = jest.fn();
    const complete = {first_name: 'A', last_name: 'B', address_line_1: '1 Main St', city: 'Town', country_code: 'US', province_code: 'NY', postal_code: '10001'};
    const makeState = (errors: Array<object> = [], billingType = 'same') => ({
        ...stateMock,
        errors,
        appSetting: {...stateMock.appSetting, billingType},
        data: {...stateMock.data, application_state: {...stateMock.data.application_state, addresses: {shipping: {...complete}, billing: {...complete}}}},
    });

    beforeEach(() => {
        jest.resetAllMocks();
        dispatch.mockResolvedValue(undefined);
        validateBillingAddressMock.mockReturnValue(jest.fn());
    });

    test('passes without validating when Bold already holds both addresses', async () => {
        getShippingAddressMock.mockReturnValue({...complete} as never);
        getBillingAddressMock.mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState());
        await expect(validateAddressesBeforeOrder(dispatch, getState)).resolves.toBe(true);
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('validates an address Bold does not hold yet and passes once it is posted', async () => {
        getShippingAddressMock.mockReturnValueOnce({} as never).mockReturnValue({...complete} as never);
        getBillingAddressMock.mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState());
        await expect(validateAddressesBeforeOrder(dispatch, getState)).resolves.toBe(true);
        expect(dispatch).toHaveBeenCalledWith(validateShippingAddress);
    });

    test('fails and leaves the errors when the validation produced address errors', async () => {
        getShippingAddressMock.mockReturnValue({} as never);
        getBillingAddressMock.mockReturnValue({...complete} as never);
        const errors = [{field: 'address', address_type: 'shipping', message: 'We couldn\'t find this street address.'}];
        getState.mockReturnValue(makeState(errors));
        await expect(validateAddressesBeforeOrder(dispatch, getState)).resolves.toBe(false);
        expect(dispatch).toHaveBeenCalledWith(validateShippingAddress);
    });

    test('validates a different billing address that Bold does not hold', async () => {
        getShippingAddressMock.mockReturnValue({...complete} as never);
        getBillingAddressMock.mockReturnValueOnce({} as never).mockReturnValue({...complete} as never);
        getState.mockReturnValue(makeState([], 'custom'));
        await expect(validateAddressesBeforeOrder(dispatch, getState)).resolves.toBe(true);
        expect(validateBillingAddressMock).toHaveBeenCalledTimes(1);
        expect(dispatch).not.toHaveBeenCalledWith(validateShippingAddress);
    });
});
