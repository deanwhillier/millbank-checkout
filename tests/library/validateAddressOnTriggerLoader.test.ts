import {applyMiddleware, createStore} from 'redux';
import thunkMiddleware from 'redux-thunk';
import {baseReturnObject, getBillingAddress, getShippingAddress, validateAddress} from '@boldcommerce/checkout-frontend-library';
import {mocked} from 'jest-mock';
import RootReducer from 'src/reducer/rootReducer';
import {validateAddressOnTrigger} from 'src/library';
import {clearAddressAttempted, clearAddressPosted, clearAddressRejected, markAddressRejected} from 'src/utils';
import {Constants} from 'src/constants';
import {stateMock} from 'src/mocks';

// Real store, reducers and thunks: only Bold's library is mocked. The loader state at the end is what is asserted.
jest.mock('@boldcommerce/checkout-frontend-library', () => ({
    ...jest.requireActual('@boldcommerce/checkout-frontend-library'),
    getShippingAddress: jest.fn(),
    getBillingAddress: jest.fn(),
    validateAddress: jest.fn(),
    batchRequest: jest.fn(),
}));

const getShippingAddressMock = mocked(getShippingAddress, true);
const getBillingAddressMock = mocked(getBillingAddress, true);
const validateAddressMock = mocked(validateAddress, true);

describe('validateAddressOnTrigger: shipping-lines loader after an address is corrected back to the held one', () => {
    const held = {first_name: 'A', last_name: 'B', address_line_1: '1 Main St', city: 'Town', country_code: 'US', province_code: 'NY', postal_code: '10001', country: 'United States', province: 'New York', address_line_2: '', business_name: '', phone_number: ''};

    const makeStore = (billingType: string, shipping: Record<string, unknown>, billing: Record<string, unknown>) => {
        const store = createStore(RootReducer, {
            ...stateMock,
            appSetting: {...stateMock.appSetting, isOnePageTheme: true, billingType},
            data: {...stateMock.data, application_state: {...stateMock.data.application_state, addresses: {shipping, billing}}},
        } as never, applyMiddleware(thunkMiddleware));
        return store;
    };

    beforeEach(() => {
        jest.clearAllMocks();
        clearAddressAttempted();
        clearAddressRejected();
        clearAddressPosted();
        validateAddressMock.mockResolvedValue({...baseReturnObject, success: true});
    });

    test.each([
        ['strictly equal', held],
        ['equal apart from letter case and spaces', {...held, address_line_1: ` ${held.address_line_1.toUpperCase()} `}],
    ])('shipping, billing same as shipping, %s: the loader ends off and the address is valid', async (_name, corrected) => {
        getShippingAddressMock.mockReturnValue({...held} as never);
        getBillingAddressMock.mockReturnValue({...held} as never);
        const store = makeStore(Constants.SHIPPING_SAME, corrected, held);
        markAddressRejected(Constants.SHIPPING);
        await store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never);

        const state = store.getState();
        expect(state.isLoading.shippingLines).toBeFalsy();
        expect(state.isValid.shippingAddress).toBe(true);
        expect(validateAddressMock).not.toHaveBeenCalled();
    });

    test('billing same as shipping: billing in redux is the corrected shipping address, not the rejected one', async () => {
        getShippingAddressMock.mockReturnValue({...held} as never);
        getBillingAddressMock.mockReturnValue({...held} as never);
        const rejectedStreet = {...held, address_line_1: '99 Made Up Rd'};
        const store = makeStore(Constants.SHIPPING_SAME, held, rejectedStreet);
        markAddressRejected(Constants.SHIPPING);
        await store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never);

        expect(store.getState().data.application_state.addresses.billing).toEqual(held);
        expect(validateAddressMock).not.toHaveBeenCalled();
    });

    test('billing (different from shipping): no loader is set and the address is valid', async () => {
        getShippingAddressMock.mockReturnValue({...held} as never);
        getBillingAddressMock.mockReturnValue({...held} as never);
        const store = makeStore(Constants.SHIPPING_DIFFERENT, held, held);
        markAddressRejected(Constants.BILLING);
        await store.dispatch(validateAddressOnTrigger(Constants.BILLING) as never);

        const state = store.getState();
        expect(state.isLoading.shippingLines).toBeFalsy();
        expect(state.isValid.billingAddress).toBe(true);
        expect(validateAddressMock).not.toHaveBeenCalled();
    });

    test('control: a changed address is still validated (loader on, then the batch handles it)', async () => {
        getShippingAddressMock.mockReturnValue({...held} as never);
        getBillingAddressMock.mockReturnValue({...held} as never);
        const store = makeStore(Constants.SHIPPING_SAME, {...held, address_line_1: '9 Elm Rd'}, held);
        await store.dispatch(validateAddressOnTrigger(Constants.SHIPPING) as never);
        expect(validateAddressMock).toHaveBeenCalledTimes(1);
    });
});
