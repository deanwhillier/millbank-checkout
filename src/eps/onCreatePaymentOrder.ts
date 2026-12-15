import {
    IAddress,
    IApiSuccessResponse,
    IWalletPayCreateOrderRequest,
    IWalletPayCreateOrderResponse,
    getShipping,
    getShippingAddress,
    walletPayCreateOrder
} from '@boldcommerce/checkout-frontend-library';
import {
    IApplePayOnApprovePayload,
    IGatewayType,
    IGooglePayOnApprovePayload,
    IOnCreatePaymentOrderResponse
} from 'src/types';
import {compareAddresses, formatApplePayContactToCheckoutAddress, formatShippingAddressGoogle} from 'src/utils';
import {defaultAddressState} from 'src/constants';
import {hydrateOrder} from 'src/eps';
import {resetWalletOrderTotal} from 'src/eps/walletOrderTotal';

import ApplePayPaymentContact = ApplePayJS.ApplePayPaymentContact;

// beforeCreate runs after the order is hydrated and before the wallet order is created: it throws when shipping is not on the order
export async function onCreatePaymentOrder(type: IGatewayType, payload: IWalletPayCreateOrderRequest | IApplePayOnApprovePayload | IGooglePayOnApprovePayload, beforeCreate?: () => Promise<void>): Promise<IOnCreatePaymentOrderResponse> {
    switch (type) {
        case 'ppcp': {
            let hydrated = false;
            if (payload.payment_data &&
                (payload.payment_data['payment_type'] === 'apple' || payload.payment_data['payment_type'] === 'google')) {
                const type = payload.payment_data['payment_type'];
                let shippingAddress: IAddress | undefined;
                let billingAddress: IAddress | undefined;
                let firstName = '';
                let lastName = '';
                let email = '';

                if (type === 'apple') {
                    const {shipping_address, billing_address} = (payload as IApplePayOnApprovePayload).payment_data;
                    const {
                        givenName,
                        familyName,
                        emailAddress,
                        phoneNumber
                    } = shipping_address ?? {} as ApplePayPaymentContact;
                    firstName = givenName || '';
                    lastName = familyName || '';
                    email = emailAddress || '';

                    if (!shipping_address || !billing_address) {
                        throw new Error('Missing updated shipping and billing addresses');
                    }

                    if (billing_address && !billing_address.phoneNumber && phoneNumber) {
                        billing_address.phoneNumber = phoneNumber;
                    }

                    shippingAddress = formatApplePayContactToCheckoutAddress(shipping_address);
                    billingAddress = formatApplePayContactToCheckoutAddress(billing_address);

                    if (shippingAddress && billingAddress) {
                        await hydrateOrder(shippingAddress, billingAddress, firstName, lastName, email);
                        hydrated = true;
                    } else {
                        throw new Error('Missing shipping and billing addresses to hydrate the order');
                    }
                } else if (type === 'google') {
                    const {
                        shipping_address,
                        billing_address,
                        customer
                    } = (payload as IGooglePayOnApprovePayload).payment_data;
                    const isWalletRender = (payload as IGooglePayOnApprovePayload).payment_data.is_wallet_pay ?? true;
                    firstName = customer?.first_name || '';
                    lastName = customer?.last_name || '';
                    email = customer?.email_address || '';

                    if(isWalletRender) {
                        if (!shipping_address || !billing_address) {
                            throw new Error('Missing updated shipping and billing addresses');
                        }

                        shippingAddress = formatShippingAddressGoogle(shipping_address);
                        billingAddress = formatShippingAddressGoogle(billing_address);

                        if (shippingAddress && billingAddress) {
                            await hydrateOrder(shippingAddress, billingAddress, firstName, lastName, email);
                            hydrated = true;
                        } else {
                            throw new Error('Missing shipping and billing addresses to hydrate the order');
                        }
                    }
                }
            }

            // PayPal through Bold is never shown an amount by checkout: an amount recorded for an earlier sheet (opened and
            // cancelled) must not count against it
            if (!hydrated) {
                resetWalletOrderTotal();
            }
            // A PayPal button pressed before Bold offers any shipping line (no address yet, or only part of one) has no
            // shipping to check yet: it is checked when the shopper approves, before the payment is captured
            // (onApprovePaymentOrder). Every other order is checked here.
            const orderHasNoShippingYet = !hydrated && (!getShipping().available_shipping_lines?.length || compareAddresses(getShippingAddress(), defaultAddressState));
            if (beforeCreate && !orderHasNoShippingYet) {
                await beforeCreate();
            }
            const paymentResult = await walletPayCreateOrder(payload);
            if (paymentResult.success) {
                const {data} = paymentResult.response as IApiSuccessResponse;
                const {payment_data} = data as IWalletPayCreateOrderResponse;
                const orderId = payment_data.id as string;
                return {payment_data: {id: orderId}};
            } else {
                throw new Error('Unable to create order');
            }
        }
    }
    throw new Error('Function not implemented for payment gateway');
}
