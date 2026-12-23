import {IWalletPayOnShippingRequest, walletPayOnShipping} from '@boldcommerce/checkout-frontend-library';
import {getOrderedShipping} from 'src/utils/shippingLineChoice';
import {
    IApplePayOnUpdatePayload,
    IBraintreePaypalOnUpdatePaymentPayload,
    IGatewayType,
    IGooglePayOnUpdatePayload,
    IOnUpdateStripePayload,
    IOrderDataPayload
} from 'src/types';
import {formatApplePayContactToCheckoutAddress, formatShippingAddressGoogle} from 'src/utils';
import {
    braintreeAppleUpdateOrder,
    confirmShippingLineOnOrder,
    braintreeGoogleUpdateOrder,
    braintreePaypalUpdateOrder,
    ensureShippingLineSelected,
    onRequireOrderData,
    stripeUpdateOrder,
    updateOnShippingContactSelected,
    updateOnShippingMethodSelected
} from 'src/eps';
import {resetWalletOrderTotal} from 'src/eps/walletOrderTotal';

import ApplePayShippingMethod = ApplePayJS.ApplePayShippingMethod;
import GooglePayAddress = google.payments.api.IntermediateAddress;
import GooglePaySelectionOption = google.payments.api.SelectionOption
type IPayload = IWalletPayOnShippingRequest | IApplePayOnUpdatePayload | IGooglePayOnUpdatePayload | IBraintreePaypalOnUpdatePaymentPayload;

export async function onUpdatePaymentOrder(type: IGatewayType, payload: IPayload): Promise<Record<string, unknown> | IOrderDataPayload> {
    // each update starts a new look at the order: an amount shown to an earlier sheet is out of date (onRequireOrderData records the new one)
    resetWalletOrderTotal();
    switch (type) {
        case 'ppcp': {
            if (payload.payment_data &&
                (payload.payment_data['payment_type'] === 'apple' || payload.payment_data['payment_type'] === 'google')) {
                const type = payload.payment_data['payment_type'];
                const {require_order_data: requirements} = payload as IApplePayOnUpdatePayload | IGooglePayOnUpdatePayload;
                const {shipping_address, shipping_options} = payload.payment_data;
                if (shipping_address) {
                    const shippingAddress = type === 'apple' ? formatApplePayContactToCheckoutAddress(shipping_address) : formatShippingAddressGoogle((shipping_address as GooglePayAddress));
                    await updateOnShippingContactSelected(shippingAddress);
                }
                if (shipping_options) {
                    const {available_shipping_lines: shippingLines} = getOrderedShipping();
                    const option = shippingLines.find(line =>
                        line.id === (shipping_options as ApplePayShippingMethod).identifier
                        || line.id === (shipping_options as GooglePaySelectionOption).id
                    );
                    if (option) {
                        await updateOnShippingMethodSelected(option);
                    }
                }
                // the order is only changed when the sheet is handed the new order data in the same call
                if (requirements) {
                    await ensureShippingLineSelected();
                    return onRequireOrderData(requirements);
                }
            } else {
                const response = await walletPayOnShipping(payload as IWalletPayOnShippingRequest);
                if (!response.success) {
                    return {success: false};
                }
                // Bold answered for the address and PayPal now holds those amounts: only check that the order has a shipping line
                // (changing it now would leave PayPal with a different amount), and fail the update if it does not
                try {
                    await confirmShippingLineOnOrder();
                } catch (e) {
                    return {success: false};
                }
                return {success: true};
            }
            break;
        }
        case 'braintree': {
            if (payload.payment_data && (payload.payment_data['payment_type'] === 'apple' || payload.payment_data['payment_type'] === 'google' || payload.payment_data['payment_type'] === 'paypal' )) {
                const {require_order_data: requirements} = payload as IGooglePayOnUpdatePayload;
                const type = payload.payment_data['payment_type'];
                if (type === 'google') {
                    await braintreeGoogleUpdateOrder(payload as IGooglePayOnUpdatePayload);
                } else if (type === 'apple') {
                    await braintreeAppleUpdateOrder(payload as IApplePayOnUpdatePayload);
                } else {
                    await braintreePaypalUpdateOrder(payload as IBraintreePaypalOnUpdatePaymentPayload);
                }
                // the order is only changed when the sheet is handed the new order data in the same call
                if (requirements) {
                    await ensureShippingLineSelected();
                    return onRequireOrderData(requirements);
                }
            }
            throw new Error('Invalid payment data for braintree');
        }
        case 'stripe': {
            const {require_order_data: requirements} = payload as IOnUpdateStripePayload;
            await stripeUpdateOrder(payload as IOnUpdateStripePayload);
            if (requirements) {
                await ensureShippingLineSelected();
                return onRequireOrderData(requirements);
            }
            throw new Error('Invalid payment data for stripe');
        }
    }
    throw new Error('Function not implemented for this payment gateway');
}
