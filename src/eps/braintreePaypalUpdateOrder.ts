import {
    changeShippingLine,
    estimateShippingLines,
    estimateTaxes,
    getOrderInitialData,
    getShippingAddress,
    getShippingLines,
    IApiErrorResponse,
    setTaxes,
} from '@boldcommerce/checkout-frontend-library';
import {
    IBraintreePaypalOnUpdatePaymentPayload,
    IBraintreePaypalShippingAddress
} from 'src/types';
import {formatBraintreePaypalPartialShippingAddress, isObjectEquals, retrieveErrorFromResponse, callShippingAddressEndpoint} from 'src/utils';
import {API_RETRY} from 'src/constants';
import {getOrderedShipping, pickShippingLine, rememberWalletShippingTap} from 'src/utils/shippingLineChoice';


export async function braintreePaypalUpdateOrder(payload: IBraintreePaypalOnUpdatePaymentPayload): Promise<void> {

    const {general_settings} = getOrderInitialData();
    const rsaEnabled = general_settings.checkout_process.rsa_enabled;
    const {shipping_address, shipping_options} = payload.payment_data;
    let address;
    if (shipping_address) {
        address = formatBraintreePaypalPartialShippingAddress(shipping_address as IBraintreePaypalShippingAddress);
        if (!isObjectEquals(address, getShippingAddress())) {
            let shippingLinesResponse;
            if (rsaEnabled) {
                shippingLinesResponse = await estimateShippingLines(address, API_RETRY);
            } else {
                const shippingAddressResponse = await callShippingAddressEndpoint(address, false);
                if (!shippingAddressResponse.success) {
                    throw new Error('Fail to get shipping lines');
                }
                shippingLinesResponse = await getShippingLines(API_RETRY);
            }

            if (shippingLinesResponse && shippingLinesResponse.success) {
                const {selected_shipping: selectedShipping, available_shipping_lines: shippingLines} = getOrderedShipping();
                const firstLine = pickShippingLine(undefined, shippingLines);
                if (!selectedShipping && firstLine) {
                    await changeShippingLine(firstLine.id);
                }
            } else {
                const error = retrieveErrorFromResponse(shippingLinesResponse) as IApiErrorResponse;
                throw new Error(error.message);
            }
        }
    }

    if (shipping_options) {
        const {available_shipping_lines: shippingLines} = getOrderedShipping();
        const option = shippingLines.find(line => line.description === shipping_options.label);
        // a tap in the wallet's own option list is the shopper's choice (the option the sheet already shows is not a tap)
        rememberWalletShippingTap(option);
        option && await changeShippingLine(option.id, API_RETRY);
    }

    if (rsaEnabled) {
        await estimateTaxes(address, API_RETRY);
    } else {
        await setTaxes(API_RETRY);
    }
}
