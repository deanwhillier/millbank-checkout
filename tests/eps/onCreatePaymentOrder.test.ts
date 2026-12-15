import {mocked} from 'jest-mock';
import {
    baseReturnObject,
    getShipping,
    getShippingAddress,
    IWalletPayCreateOrderRequest, IWalletPayCreateOrderResponse,
    walletPayCreateOrder,
} from '@boldcommerce/checkout-frontend-library';
import {hydrateOrder, onCreatePaymentOrder} from 'src/eps';
import {applicationStateMock} from '@boldcommerce/checkout-frontend-library/lib/variables/mocks';
import {compareAddresses, formatApplePayContactToCheckoutAddress, formatShippingAddressGoogle} from 'src/utils';
import {initialDataMock} from 'src/mocks';
import {defaultAddressState} from 'src/constants';
import {getWalletOrderTotalShown, isWalletOrderTotalStale, markWalletOrderTotalStale, setWalletOrderTotalShown} from 'src/eps/walletOrderTotal';

jest.mock('@boldcommerce/checkout-frontend-library/lib/walletPay/walletPayCreateOrder');
jest.mock('src/utils/formatShippingAddressGoogle');
jest.mock('src/utils/formatApplePayContactToCheckoutAddress');
jest.mock('src/eps/hydrateOrder');
jest.mock('@boldcommerce/checkout-frontend-library/lib/state');

const walletPayCreateOrderMock = mocked(walletPayCreateOrder, true);
const formatShippingAddressGoogleMock = mocked(formatShippingAddressGoogle, true);
const formatApplePayContactToCheckoutAddressMock = mocked(formatApplePayContactToCheckoutAddress, true);
const hydrateOrderMock = mocked(hydrateOrder, true);
const getShippingAddressMock = mocked(getShippingAddress, true);
const getShippingMock = mocked(getShipping, true);
const oneLine = {id: 'a', description: 'A', amount: 100, code: ''};
describe('testing onCreatePaymentOrder', () => {

    beforeEach(() => {
        jest.resetAllMocks();
        getShippingAddressMock.mockReturnValue({...initialDataMock.application_state.addresses.shipping, id: '1'});
        getShippingMock.mockReturnValue({selected_shipping: oneLine, available_shipping_lines: [oneLine], taxes: [], discounts: []} as never);
    });

    test('testing with ppcp type successful', async () => {
        const response: IWalletPayCreateOrderResponse = {
            payment_data: {
                id: 'test-order'
            },
            application_state: applicationStateMock
        };
        const paymentReturn = {...baseReturnObject};
        paymentReturn.success = true;
        paymentReturn.response = {data: response};
        walletPayCreateOrderMock.mockReturnValue(Promise.resolve(paymentReturn));

        const payload: IWalletPayCreateOrderRequest = {
            gateway_type: 'paypal',
            payment_data: {
                payment_type: 'paypal',
                locale: 'en',
            }
        };
        const result = await onCreatePaymentOrder('ppcp', payload);

        expect(walletPayCreateOrderMock).toHaveBeenCalledTimes(1);
        expect(walletPayCreateOrderMock).toHaveBeenCalledWith(payload);

        expect(result).toStrictEqual({payment_data: {id: 'test-order'}});
    });

    test('testing with ppcp type with error', async () => {
        const paymentReturn = {...baseReturnObject};
        paymentReturn.success = false;
        walletPayCreateOrderMock.mockReturnValue(Promise.resolve(paymentReturn));

        const payload: IWalletPayCreateOrderRequest = {
            gateway_type: 'paypal',
            payment_data: {
                payment_type: 'paypal',
                locale: 'en',
            }
        };
        await onCreatePaymentOrder('ppcp', payload).catch( e => {
            expect(e).toStrictEqual(new Error('Unable to create order'));
        });
    });

    test('testing with ppcp type with google', async () => {
        const response: IWalletPayCreateOrderResponse = {
            payment_data: {
                id: 'test-order'
            },
            application_state: applicationStateMock
        };
        const paymentReturn = {...baseReturnObject};
        paymentReturn.success = true;
        paymentReturn.response = {data: response};
        walletPayCreateOrderMock.mockReturnValue(Promise.resolve(paymentReturn));
        const shippingAddress = {...initialDataMock.application_state.addresses.shipping, id: '1'};
        formatShippingAddressGoogleMock.mockReturnValue(shippingAddress);

        const payload: IWalletPayCreateOrderRequest = {
            gateway_type: 'paypal',
            payment_data: {
                payment_type: 'google',
                locale: 'en',
                shipping_address: {
                    locality: 'Winnipeg',
                    postalCode: 'R3B 3N4',
                    countryCode: 'CA',
                    administrativeArea: 'MB',

                },
                billing_address: {
                    locality: 'Winnipeg',
                    postalCode: 'R3B 3N4',
                    countryCode: 'CA',
                    administrativeArea: 'MB',

                },
            }
        };
        const result = await onCreatePaymentOrder('ppcp', payload);

        expect(formatShippingAddressGoogleMock).toHaveBeenCalledTimes(2);
        expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
        expect(walletPayCreateOrderMock).toHaveBeenCalledTimes(1);
        expect(walletPayCreateOrderMock).toHaveBeenCalledWith(payload);
        expect(result).toStrictEqual({payment_data: {id: 'test-order'}});
    });

    test('testing with ppcp type with apple', async () => {
        const response: IWalletPayCreateOrderResponse = {
            payment_data: {
                id: 'test-order'
            },
            application_state: applicationStateMock
        };
        const paymentReturn = {...baseReturnObject};
        paymentReturn.success = true;
        paymentReturn.response = {data: response};
        walletPayCreateOrderMock.mockReturnValue(Promise.resolve(paymentReturn));
        const shippingAddress = {...initialDataMock.application_state.addresses.shipping, id: '1'};
        formatApplePayContactToCheckoutAddressMock.mockReturnValue(shippingAddress);

        const payload: IWalletPayCreateOrderRequest = {
            gateway_type: 'paypal',
            payment_data: {
                payment_type: 'apple',
                locale: 'en',
                shipping_address: {
                    emailAddress: 'test@test.com',
                    familyName: 'John',
                    givenName: 'Doe',
                    postalCode: 'R3B 3N4',
                    countryCode: 'CA',
                    administrativeArea: 'MB',

                },
                billing_address: {
                    emailAddress: 'test@test.com',
                    familyName: 'John',
                    givenName: 'Doe',
                    postalCode: 'R3B 3N4',
                    countryCode: 'CA',
                    administrativeArea: 'MB',

                },
            }
        };
        const result = await onCreatePaymentOrder('ppcp', payload);

        expect(formatApplePayContactToCheckoutAddressMock).toHaveBeenCalledTimes(2);
        expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
        expect(walletPayCreateOrderMock).toHaveBeenCalledTimes(1);
        expect(walletPayCreateOrderMock).toHaveBeenCalledWith(payload);
        expect(result).toStrictEqual({payment_data: {id: 'test-order'}});
    });

    describe('the shipping check before the wallet order is created', () => {
        const okPayment = () => {
            const paymentReturn = {...baseReturnObject};
            paymentReturn.success = true;
            paymentReturn.response = {data: {payment_data: {id: 'test-order'}, application_state: applicationStateMock}};
            walletPayCreateOrderMock.mockResolvedValue(paymentReturn);
        };
        const googlePayload = {
            gateway_type: 'paypal',
            payment_data: {
                payment_type: 'google',
                locale: 'en',
                shipping_address: {locality: 'Winnipeg', postalCode: 'R3B 3N4', countryCode: 'CA', administrativeArea: 'MB'},
                billing_address: {locality: 'Winnipeg', postalCode: 'R3B 3N4', countryCode: 'CA', administrativeArea: 'MB'},
            }
        } as IWalletPayCreateOrderRequest;
        const paypalPayload = {gateway_type: 'paypal', payment_data: {payment_type: 'paypal', locale: 'en'}} as IWalletPayCreateOrderRequest;

        test('runs after the order is hydrated and before the wallet order is created', async () => {
            okPayment();
            formatShippingAddressGoogleMock.mockReturnValue({...initialDataMock.application_state.addresses.shipping, id: '1'});
            const beforeCreate = jest.fn().mockResolvedValue(undefined);

            await onCreatePaymentOrder('ppcp', googlePayload, beforeCreate);

            expect(beforeCreate).toHaveBeenCalledTimes(1);
            expect(hydrateOrderMock.mock.invocationCallOrder[0]).toBeLessThan(beforeCreate.mock.invocationCallOrder[0]);
            expect(beforeCreate.mock.invocationCallOrder[0]).toBeLessThan(walletPayCreateOrderMock.mock.invocationCallOrder[0]);
        });

        test('a rejection stops the wallet order from being created', async () => {
            okPayment();
            formatShippingAddressGoogleMock.mockReturnValue({...initialDataMock.application_state.addresses.shipping, id: '1'});
            const beforeCreate = jest.fn().mockRejectedValue(new Error('no shipping'));

            await expect(onCreatePaymentOrder('ppcp', googlePayload, beforeCreate)).rejects.toThrow('no shipping');
            expect(walletPayCreateOrderMock).not.toHaveBeenCalled();
        });

        test('PayPal with an address on the order is checked', async () => {
            okPayment();
            const beforeCreate = jest.fn().mockResolvedValue(undefined);

            await onCreatePaymentOrder('ppcp', paypalPayload, beforeCreate);

            expect(beforeCreate).toHaveBeenCalledTimes(1);
            expect(walletPayCreateOrderMock).toHaveBeenCalledTimes(1);
        });

        test('R2-1: PayPal through Bold starts clean: an old stale amount from a cancelled sheet is forgotten before the check', async () => {
            okPayment();
            setWalletOrderTotalShown(5000);
            markWalletOrderTotalStale();
            let staleAtCheck = true;
            const beforeCreate = jest.fn().mockImplementation(async () => { staleAtCheck = isWalletOrderTotalStale(); });

            await onCreatePaymentOrder('ppcp', paypalPayload, beforeCreate);

            expect(staleAtCheck).toBe(false);
            expect(getWalletOrderTotalShown()).toBeUndefined();
        });

        test('R2-1: a wallet sheet (hydrated) keeps the amount it was shown', async () => {
            okPayment();
            formatShippingAddressGoogleMock.mockReturnValue({...initialDataMock.application_state.addresses.shipping, id: '1'});
            setWalletOrderTotalShown(5000);

            await onCreatePaymentOrder('ppcp', googlePayload, jest.fn().mockResolvedValue(undefined));

            expect(getWalletOrderTotalShown()).toBe(5000);
        });

        test('PayPal pressed before any address exists is not checked at create', async () => {
            okPayment();
            getShippingAddressMock.mockReturnValue({...defaultAddressState});
            getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [], taxes: [], discounts: []} as never);
            const beforeCreate = jest.fn().mockResolvedValue(undefined);

            await onCreatePaymentOrder('ppcp', paypalPayload, beforeCreate);

            expect(beforeCreate).not.toHaveBeenCalled();
            expect(walletPayCreateOrderMock).toHaveBeenCalledTimes(1);
        });

        test('M3: an address that is only partly there (not equal to the empty one) with no lines offered yet is not checked either', async () => {
            okPayment();
            const partial = {...defaultAddressState, country_code: 'CA', province_code: 'MB'};
            // the old test for "no address yet" saw this as an address and ran the check, which failed for want of a line
            expect(compareAddresses(partial, defaultAddressState)).toBe(false);
            expect(compareAddresses(null as never, defaultAddressState)).toBe(false);
            getShippingAddressMock.mockReturnValue(partial);
            getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [], taxes: [], discounts: []} as never);
            const beforeCreate = jest.fn().mockResolvedValue(undefined);

            await onCreatePaymentOrder('ppcp', paypalPayload, beforeCreate);

            expect(beforeCreate).not.toHaveBeenCalled();
            expect(walletPayCreateOrderMock).toHaveBeenCalledTimes(1);
        });

        test('M3: a missing address with no lines offered yet is not checked', async () => {
            okPayment();
            getShippingAddressMock.mockReturnValue(null as never);
            getShippingMock.mockReturnValue({selected_shipping: null, available_shipping_lines: [], taxes: [], discounts: []} as never);
            const beforeCreate = jest.fn().mockResolvedValue(undefined);

            await onCreatePaymentOrder('ppcp', paypalPayload, beforeCreate);

            expect(beforeCreate).not.toHaveBeenCalled();
        });
    });
});
