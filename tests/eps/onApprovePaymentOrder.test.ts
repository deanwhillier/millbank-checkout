import {mocked} from 'jest-mock';
import {
    baseReturnObject,
    walletPayOnApprove
} from '@boldcommerce/checkout-frontend-library';
import {hydrateOrder, onApprovePaymentOrder, requireShippingBeforeApproval} from 'src/eps';
import {displayOrderProcessingScreen, processOrder} from 'src/library';
import {actionAddError} from 'src/action';
import {
    IApplePayOnApprovePayload,
    IBraintreePaypalOnApprovePayload,
    IGooglePayOnApprovePayload,
    IOnApproveStripePayload,
} from 'src/types';
import {
    formatApplePayContactToCheckoutAddress,
    formatBraintreePaypalAddress,
    formatShippingAddressGoogle, formatStripeBillingAddress, formatStripeShippingAddress
} from 'src/utils';
import {initialDataMock} from 'src/mocks';
import {fetchShippingLinesBeforeApproval} from 'src/eps/ensureShippingLineSelected';
jest.mock('src/utils/formatApplePayContactToCheckoutAddress');
jest.mock('src/eps/hydrateOrder');
jest.mock('src/eps/ensureShippingLineSelected');
jest.mock('src/utils/formatShippingAddressGoogle');
jest.mock('src/utils/formatBraintreePaypalAddress');
jest.mock('src/utils/formatStripeShippingAddress');
jest.mock('src/utils/formatStripeBillingAddress');
jest.mock('@boldcommerce/checkout-frontend-library/lib/walletPay/walletPayOnApprove');
jest.mock('src/library/displayOrderProcessingScreen');
jest.mock('src/library/processOrder');
jest.mock('src/action/appAction');

const walletPayOnApproveMock = mocked(walletPayOnApprove, true);
const displayOrderProcessingScreenMock = mocked(displayOrderProcessingScreen, true);
const processOrderMock = mocked(processOrder, true);
const actionAddErrorMock = mocked(actionAddError, true);
const formatApplePayContactToCheckoutAddressMock = mocked(formatApplePayContactToCheckoutAddress, true);
const hydrateOrderMock = mocked(hydrateOrder, true);
const requireShippingBeforeApprovalMock = mocked(requireShippingBeforeApproval, true);
const fetchShippingLinesBeforeApprovalMock = mocked(fetchShippingLinesBeforeApproval, true);
const FETCH_FAILED_MESSAGE = 'Unable to fetch the shipping options';
const formatShippingAddressGoogleMock = mocked(formatShippingAddressGoogle, true);
const formatBraintreePaypalAddressMock = mocked(formatBraintreePaypalAddress, true);
const formatStripeShippingAddressMock = mocked(formatStripeShippingAddress, true);

describe('testing onApprovePaymentOrder', () => {

    const dispatchMock = jest.fn();
    const historyMock = jest.fn();
    beforeEach(() => {
        jest.resetAllMocks();
        requireShippingBeforeApprovalMock.mockResolvedValue(undefined);
    });

    test('testing with ppcp type', async () => {
        const paymentReturn = {...baseReturnObject};
        paymentReturn.success = true;
        walletPayOnApproveMock.mockReturnValue(Promise.resolve(paymentReturn));
        const payload = {data: '123'};
        await onApprovePaymentOrder(dispatchMock, historyMock,'ppcp',{payment_id: '234'}, payload);

        expect(walletPayOnApproveMock).toHaveBeenCalledTimes(1);
        expect(walletPayOnApproveMock).toHaveBeenCalledWith(payload);
        expect(dispatchMock).toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(0);
    });

    test('testing with ppcp type with errors', async () => {
        const paymentReturn = {...baseReturnObject};
        walletPayOnApproveMock.mockReturnValue(Promise.resolve(paymentReturn));
        const payload = {data: '123'};
        await onApprovePaymentOrder(dispatchMock, historyMock,'ppcp',{payment_id: '234'}, payload);

        expect(walletPayOnApproveMock).toHaveBeenCalledTimes(1);
        expect(walletPayOnApproveMock).toHaveBeenCalledWith(payload);
        expect(dispatchMock).not.toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(0);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(1);
    });

    test('testing with ppcp and apple pay', async () => {
        const payload: IApplePayOnApprovePayload = {
            gateway_type: 'apple',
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
        await onApprovePaymentOrder(dispatchMock, historyMock,'ppcp',{payment_id: '234'}, payload);

        expect(dispatchMock).toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(0);
    });

    test('testing with braintree and apple pay', async () => {
        const payload: IApplePayOnApprovePayload = {
            gateway_type: 'apple',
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
        await onApprovePaymentOrder(dispatchMock, historyMock,'braintree',{payment_id: '234'}, payload);

        expect(formatApplePayContactToCheckoutAddressMock).toHaveBeenCalledTimes(2);
        expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(0);
    });

    test('testing with braintree and google pay', async () => {
        const shippingAddress = {...initialDataMock.application_state.addresses.shipping, id: '1'};
        formatShippingAddressGoogleMock.mockReturnValue(shippingAddress);

        const payload: IGooglePayOnApprovePayload = {
            gateway_type: 'google',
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

        await onApprovePaymentOrder(dispatchMock, historyMock,'braintree',{payment_id: '234'}, payload);

        expect(formatShippingAddressGoogleMock).toHaveBeenCalledTimes(2);
        expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(0);
    });

    test('testing with braintree and paypal', async () => {
        const payload: IBraintreePaypalOnApprovePayload = {
            gateway_type: 'paypal',
            payment_data: {
                payment_type: 'paypal',
                locale: 'en',
                shipping_address: {
                    line1: '123 street',
                    city: 'Winnipeg',
                    postalCode: 'R3B 3N4',
                    countryCode: 'CA',
                    state: 'MB',

                },
                billing_address: {
                    line1: '123 street',
                    city: 'Winnipeg',
                    postalCode: 'R3B 3N4',
                    countryCode: 'CA',
                    state: 'MB',

                },
                is_wallet_pay: true,
                customer: {
                    first_name: 'John',
                    last_name: 'Doe',
                    email_address: 'test@test.com',
                }
            }
        };

        await onApprovePaymentOrder(dispatchMock, historyMock,'braintree',{payment_id: '234'}, payload);

        expect(formatBraintreePaypalAddressMock).toHaveBeenCalledTimes(2);
        expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(0);
    });

    test('testing with stripe', async () => {
        const payload: IOnApproveStripePayload = {
            gateway_type: 'stripe',
            payment_data: {
                shipping_address: {
                    city: 'Winnipeg',
                    country: 'CA',
                    phone: '11111111111',
                    postalCode: '',
                    recipient: 'John Doe',
                    region: '',
                },
                card: {
                    address_city: 'Winnipeg',
                    address_country: 'CA',
                    address_line1: '123 street',
                    address_line1_check: 'test',
                    address_line2: '',
                    address_state: '',
                    address_zip: '',
                    address_zip_check: '',
                    brand: '',
                    country: 'CA',
                    dynamic_last4: '1234',
                    exp_month: 11,
                    exp_year: 2077,
                    funding: 'test',
                    id: '1',
                    last4: '1234',
                    name: 'some name',
                    object: '',
                    tokenization_method: '',
                    currency: 'CAD',
                    cvc_check: 'test',
                },
                customer: {
                    payerEmail: 'test@test.com',
                    payerName: 'John Doe',
                    payerPhone: '11111111111',
                }
            }
        };

        await onApprovePaymentOrder(dispatchMock, historyMock,'stripe',{payment_id: '234'}, payload);

        expect(formatStripeShippingAddressMock).toHaveBeenCalledTimes(1);
        expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
        expect(dispatchMock).toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        expect(processOrderMock).toHaveBeenCalledTimes(1);
        expect(actionAddErrorMock).toHaveBeenCalledTimes(0);
    });

    describe('shipping is on the order before the payment is captured', () => {
        const approvedPayPal = () => {
            const paymentReturn = {...baseReturnObject};
            paymentReturn.success = true;
            walletPayOnApproveMock.mockReturnValue(Promise.resolve(paymentReturn));
        };

        test('PayPal (Bold gateway): checked after the approval call and before the order is processed', async () => {
            approvedPayPal();
            const order: Array<string> = [];
            requireShippingBeforeApprovalMock.mockImplementation(async () => { order.push('check'); });
            processOrderMock.mockImplementation((() => { order.push('process'); return jest.fn(); }) as never);

            await onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '234'}, {data: '123'});

            expect(requireShippingBeforeApprovalMock).toHaveBeenCalledWith(dispatchMock);
            expect(order).toEqual(['check', 'process']);
        });

        test('PayPal (Bold gateway): when shipping is not on the order nothing is processed', async () => {
            approvedPayPal();
            requireShippingBeforeApprovalMock.mockRejectedValue(new Error('Shipping is not on the order'));

            await expect(onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '234'}, {data: '123'})).rejects.toThrow('Shipping is not on the order');

            expect(processOrderMock).not.toHaveBeenCalled();
            expect(dispatchMock).not.toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        });

        test('PayPal (Bold gateway): a failed approval is not checked and shows its own error', async () => {
            walletPayOnApproveMock.mockReturnValue(Promise.resolve({...baseReturnObject}));

            await onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '234'}, {data: '123'});

            expect(requireShippingBeforeApprovalMock).not.toHaveBeenCalled();
            expect(actionAddErrorMock).toHaveBeenCalledTimes(1);
        });

        test('Braintree PayPal: checked after the order is hydrated and before processing; failure stops it', async () => {
            const payload = {
                gateway_type: 'braintree',
                payment_data: {
                    payment_type: 'paypal', locale: 'en', is_wallet_pay: true,
                    shipping_address: {line1: 'a'}, billing_address: {line1: 'a'},
                    customer: {first_name: 'A', last_name: 'B', email_address: 'a@b.c'},
                },
            } as unknown as IBraintreePaypalOnApprovePayload;
            formatBraintreePaypalAddressMock.mockReturnValue({} as never);
            const order: Array<string> = [];
            hydrateOrderMock.mockImplementation(async () => { order.push('hydrate'); });
            requireShippingBeforeApprovalMock.mockImplementation(async () => { order.push('check'); throw new Error('Shipping is not on the order'); });

            await expect(onApprovePaymentOrder(dispatchMock, historyMock, 'braintree', {payment_id: '1'}, payload)).rejects.toThrow('Shipping is not on the order');

            expect(order).toEqual(['hydrate', 'check']);
            expect(processOrderMock).not.toHaveBeenCalled();
        });

        test('Stripe: checked after hydrate, failure stops it before processing', async () => {
            const payload = {
                payment_data: {
                    customer: {payerName: 'A B', payerEmail: 'a@b.c', payerPhone: '1'},
                    shipping_address: {phone: '1'}, card: {},
                },
            } as unknown as IOnApproveStripePayload;
            formatStripeShippingAddressMock.mockReturnValue({} as never);
            mocked(formatStripeBillingAddress, true).mockReturnValue({} as never);
            requireShippingBeforeApprovalMock.mockRejectedValue(new Error('Shipping is not on the order'));

            await expect(onApprovePaymentOrder(dispatchMock, historyMock, 'stripe', {payment_id: '1'}, payload)).rejects.toThrow('Shipping is not on the order');

            expect(hydrateOrderMock).toHaveBeenCalledTimes(1);
            expect(processOrderMock).not.toHaveBeenCalled();
        });
    });

    describe('the shipping options for the full address are fetched before the check', () => {
        const order: Array<string> = [];
        const trace = () => {
            order.length = 0;
            hydrateOrderMock.mockImplementation(async () => void order.push('hydrate'));
            fetchShippingLinesBeforeApprovalMock.mockImplementation(async () => void order.push('fetch'));
            requireShippingBeforeApprovalMock.mockImplementation(async () => void order.push('check'));
            processOrderMock.mockImplementation((() => (order.push('process'), jest.fn())) as never);
        };
        const failFetch = () => fetchShippingLinesBeforeApprovalMock.mockRejectedValue(new Error(FETCH_FAILED_MESSAGE));
        const person = {first_name: 'A', last_name: 'B', email_address: 'a@b.c'};
        const braintreePayloads: Record<string, unknown> = {
            paypal: {payment_data: {payment_type: 'paypal', locale: 'en', is_wallet_pay: true, shipping_address: {line1: 'a'}, billing_address: {line1: 'a'}, customer: person}},
            google: {payment_data: {payment_type: 'google', locale: 'en', is_wallet_pay: true, shipping_address: {}, billing_address: {}, email: 'a@b.c'}},
            apple: {payment_data: {payment_type: 'apple', locale: 'en', shipping_address: {givenName: 'A', familyName: 'B', emailAddress: 'a@b.c'}, billing_address: {}}},
        };
        const stripePayload = {payment_data: {customer: {payerName: 'A B', payerEmail: 'a@b.c', payerPhone: '1'}, shipping_address: {phone: '1'}, card: {}}} as unknown as IOnApproveStripePayload;

        beforeEach(() => {
            formatBraintreePaypalAddressMock.mockReturnValue({} as never);
            formatShippingAddressGoogleMock.mockReturnValue({} as never);
            formatApplePayContactToCheckoutAddressMock.mockReturnValue({} as never);
            formatStripeShippingAddressMock.mockReturnValue({} as never);
            mocked(formatStripeBillingAddress, true).mockReturnValue({} as never);
            trace();
        });

        test.each(['paypal', 'google', 'apple'])('Braintree %s: hydrate, then fetch, then check, then process', async (kind) => {
            await onApprovePaymentOrder(dispatchMock, historyMock, 'braintree', {payment_id: '1'}, braintreePayloads[kind] as never);
            expect(order).toEqual(['hydrate', 'fetch', 'check', 'process']);
            expect(fetchShippingLinesBeforeApprovalMock).toHaveBeenCalledWith();
        });

        test.each(['paypal', 'google', 'apple'])('Braintree %s: a failed fetch blocks before the check and the order is not processed', async (kind) => {
            failFetch();
            await expect(onApprovePaymentOrder(dispatchMock, historyMock, 'braintree', {payment_id: '1'}, braintreePayloads[kind] as never)).rejects.toThrow(FETCH_FAILED_MESSAGE);
            expect(order).toEqual(['hydrate']);
            expect(requireShippingBeforeApprovalMock).not.toHaveBeenCalled();
            expect(processOrderMock).not.toHaveBeenCalled();
            expect(dispatchMock).not.toHaveBeenCalledWith(displayOrderProcessingScreenMock);
        });

        test('Stripe: hydrate, then fetch, then check, then process', async () => {
            await onApprovePaymentOrder(dispatchMock, historyMock, 'stripe', {payment_id: '1'}, stripePayload);
            expect(order).toEqual(['hydrate', 'fetch', 'check', 'process']);
        });

        test('Stripe: a failed fetch blocks before the check and the order is not processed', async () => {
            failFetch();
            await expect(onApprovePaymentOrder(dispatchMock, historyMock, 'stripe', {payment_id: '1'}, stripePayload)).rejects.toThrow(FETCH_FAILED_MESSAGE);
            expect(requireShippingBeforeApprovalMock).not.toHaveBeenCalled();
            expect(processOrderMock).not.toHaveBeenCalled();
        });

        test('PayPal through Bold: fetch, then check, then process (defence in depth)', async () => {
            walletPayOnApproveMock.mockResolvedValue({...baseReturnObject, success: true});
            await onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '1'}, {data: '123'});
            expect(order).toEqual(['fetch', 'check', 'process']);
        });

        test('Apple Pay / Google Pay through Bold: fetch, then check, then process', async () => {
            await onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '1'}, {payment_data: {payment_type: 'google'}});
            expect(order).toEqual(['fetch', 'check', 'process']);
        });

        test.each(['paypal', 'google'])('%s through Bold: a failed fetch blocks before the check and the order is not processed', async (kind) => {
            failFetch();
            walletPayOnApproveMock.mockResolvedValue({...baseReturnObject, success: true});
            const payload = kind === 'paypal' ? {data: '123'} : {payment_data: {payment_type: 'google'}};
            await expect(onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '1'}, payload)).rejects.toThrow(FETCH_FAILED_MESSAGE);
            expect(requireShippingBeforeApprovalMock).not.toHaveBeenCalled();
            expect(processOrderMock).not.toHaveBeenCalled();
        });

        test('PayPal through Bold: a declined approval fetches nothing and shows its own error', async () => {
            walletPayOnApproveMock.mockResolvedValue({...baseReturnObject});
            await onApprovePaymentOrder(dispatchMock, historyMock, 'ppcp', {payment_id: '1'}, {data: '123'});
            expect(fetchShippingLinesBeforeApprovalMock).not.toHaveBeenCalled();
            expect(actionAddErrorMock).toHaveBeenCalledTimes(1);
        });
    });
});
